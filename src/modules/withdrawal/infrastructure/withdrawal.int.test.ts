import { randomBytes } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  ConflictError,
  ForbiddenError,
  InsufficientBalanceError,
  InvalidTransitionError,
  ValidationError,
} from "@/core/errors";
import { rp } from "@/core/money";
import type { RateLimiter } from "@/core/rate-limiter";
import { makeFieldCrypto } from "@/lib/field-crypto";
import { makePrismaUnitOfWork } from "@/lib/unit-of-work";
import { record } from "@/modules/audit/infrastructure/prisma-audit";
import type { Tx } from "@/core/unit-of-work";
import { makePrismaConfig } from "@/modules/config/infrastructure/prisma-config";
import { notify } from "@/modules/notification/infrastructure/prisma-notification";
import { makePayoutMethods } from "@/modules/payout-method/application/payout-methods";
import { makePrismaPayoutMethodRepo } from "@/modules/payout-method/infrastructure/prisma-payout-method-repo";
import { makeWalletService } from "@/modules/wallet/application/wallet-service";
import { makePrismaWalletRepo } from "@/modules/wallet/infrastructure/prisma-wallet-repo";
import { createTestUser, resetTables, testDb } from "@/test/test-db";
import { makeCancelWithdrawal } from "../application/cancel-withdrawal";
import { makeCreateWithdrawal } from "../application/create-withdrawal";
import type { Notify } from "../application/ports";
import { makeWithdrawalReview } from "../application/review";
import { makeWithdrawalQueries } from "./prisma-withdrawal-queries";
import { makePrismaWithdrawalRepo } from "./prisma-withdrawal-repo";

// The whole sell flow on real Postgres (Neon test branch). Only the rate limiter is faked.
const allow = {
  hit: async () => ({ allowed: true, retryAfterSec: 0 }),
} satisfies RateLimiter;
const uow = makePrismaUnitOfWork(testDb);
const wallet = makeWalletService({ repo: makePrismaWalletRepo(testDb) });
let clock = new Date();
const payoutMethods = makePayoutMethods({
  uow,
  repo: makePrismaPayoutMethodRepo(),
  cipher: makeFieldCrypto(randomBytes(32).toString("base64")),
  limiter: allow,
  now: () => clock,
});
const config = makePrismaConfig(testDb);
const deps = {
  uow,
  repo: makePrismaWithdrawalRepo(),
  config: {
    ...config,
    isSellingPaused: (tx: Tx) => config.isPaused("sell", tx),
  },
  payout: payoutMethods,
  wallet,
  audit: record,
  notify: notify as Notify,
  limiter: allow,
  now: () => clock,
};
const create = makeCreateWithdrawal(deps);
const cancel = makeCancelWithdrawal(deps);
const review = makeWithdrawalReview(deps);
const queries = makeWithdrawalQueries(testDb);

let user: string;
let admin: string;
let admin2: string;
let pm: string;
let seq = 0;

async function fund(userId: string, amount: bigint) {
  await uow.run((tx) =>
    wallet.credit(tx, {
      userId,
      amount: rp(amount),
      depositId: `seed-${++seq}`,
    }),
  );
}

/** A UPI payout method already past its 24 h cooling period. */
async function usableMethod(userId: string) {
  const m = await payoutMethods.add({
    userId,
    holderName: "Int Test",
    type: "UPI",
    upiId: `seller${++seq}@okaxis`,
  });
  await testDb.payoutMethod.update({
    where: { id: m.id },
    data: { usableAfter: new Date(clock.getTime() - 1000) },
  });
  return m.id;
}

const sell = (amount: bigint, userId = user, payoutMethodId = pm) =>
  create({ userId, rp: amount, payoutMethodId });
const ref = () => `UTR${String(++seq).padStart(9, "0")}`;
const balance = (userId = user) => wallet.getBalance(userId);

beforeEach(async () => {
  await resetTables();
  clock = new Date();
  [user, admin, admin2] = await Promise.all([
    createTestUser(),
    createTestUser(),
    createTestUser(),
  ]);
  // Sell rate ₹0.95 per RP.
  await testDb.rate.create({ data: { buyRate: "1.0000", sellRate: "0.9500" } });
  await fund(user, 100_000n);
  pm = await usableMethod(user);
});

afterAll(async () => {
  await resetTables();
});

describe("sell flow on Postgres", () => {
  it("create → claim → mark paid: locks, then debits once, with audits and notifications", async () => {
    const w = await sell(1_000n);
    expect(w.inrPaise).toBe(95_000n); // floor(1000 × 0.95 × 100)
    expect(w.reference).toMatch(/^WD/);
    expect(w.payoutSnapshot.type).toBe("UPI");
    expect(await balance()).toMatchObject({
      availableRp: 99_000n,
      lockedRp: 1_000n,
    });

    await review.claim({ actorId: admin, withdrawalId: w.id });
    const paid = await review.markPaid({
      actorId: admin,
      withdrawalId: w.id,
      payoutRef: "upi 1234 5678 90",
    });
    expect(paid.status).toBe("PAID");
    expect(paid.payoutRef).toBe("UPI1234567890");
    expect(await balance()).toMatchObject({
      availableRp: 99_000n,
      lockedRp: 0n,
    });

    const audits = await testDb.auditLog.findMany({
      where: { entityId: w.id },
    });
    expect(audits.map((a) => a.action).sort()).toEqual([
      "withdrawal.claim",
      "withdrawal.paid",
    ]);
    expect(await testDb.notification.count({ where: { userId: user } })).toBe(
      2,
    );
    expect(await wallet.reconcile()).toEqual([]);
  });

  it("paused selling refuses new sells without locking; an open sell still gets paid (P7)", async () => {
    const open = await sell(1_000n);
    await review.claim({ actorId: admin, withdrawalId: open.id });
    await testDb.appSetting.create({
      data: { key: "selling_paused", value: true },
    });

    await expect(sell(500n, admin2)).rejects.toThrow(
      "Selling is paused right now",
    );
    expect(await testDb.withdrawal.count()).toBe(1);

    await review.markPaid({
      actorId: admin,
      withdrawalId: open.id,
      payoutRef: ref(),
    });
    expect(await balance()).toMatchObject({
      availableRp: 99_000n,
      lockedRp: 0n,
    });
  });

  it("parallel sells by one user → exactly one open sell, one lock", async () => {
    const results = await Promise.allSettled(
      Array.from({ length: 10 }, () => sell(1_000n)),
    );
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    for (const r of results)
      if (r.status === "rejected")
        expect(r.reason).toBeInstanceOf(ConflictError);
    expect(await balance()).toMatchObject({ lockedRp: 1_000n });
  });

  it("parallel sells by different users can't overdraw anyone", async () => {
    const users = await Promise.all(Array.from({ length: 10 }, createTestUser));
    await Promise.all(users.map((u) => fund(u, 500n)));
    const methods = await Promise.all(users.map(usableMethod));
    // Each tries to sell 400; then the same users race a second... one open sell each anyway.
    const results = await Promise.allSettled(
      users.map((u, i) => sell(400n, u, methods[i])),
    );
    expect(results.every((r) => r.status === "fulfilled")).toBe(true);
    for (const u of users)
      expect(await balance(u)).toMatchObject({
        availableRp: 100n,
        lockedRp: 400n,
      });
    expect(await wallet.reconcile()).toEqual([]);
  });

  it("locked RP can't be sold again", async () => {
    // Lock most of the balance directly, then try to sell more than what's left.
    await uow.run((tx) =>
      wallet.lock(tx, {
        userId: user,
        amount: rp(99_950n),
        withdrawalId: "manual",
      }),
    );
    await expect(sell(100n)).rejects.toBeInstanceOf(InsufficientBalanceError);
    expect(await testDb.withdrawal.count()).toBe(0); // the insert rolled back with the lock
  });

  it("a payout method still cooling down is refused", async () => {
    await testDb.payoutMethod.update({
      where: { id: pm },
      data: { usableAfter: new Date(Date.now() + 60_000) },
    });
    await expect(sell(1_000n)).rejects.toBeInstanceOf(ValidationError);
  });

  it("someone else's payout method is refused", async () => {
    const other = await createTestUser();
    await fund(other, 1_000n);
    await expect(sell(500n, other, pm)).rejects.toThrow();
    expect(await balance(other)).toMatchObject({ lockedRp: 0n });
  });

  it("cancel racing claim: exactly one wins; RP unlocks only if cancel won", async () => {
    for (let i = 0; i < 5; i++) {
      const w = await sell(1_000n);
      const [c, k] = await Promise.allSettled([
        cancel({ userId: user, withdrawalId: w.id }),
        review.claim({ actorId: admin, withdrawalId: w.id }),
      ]);
      expect([c.status, k.status].sort()).toEqual(["fulfilled", "rejected"]);
      const b = await balance();
      if (c.status === "fulfilled") {
        expect(b.lockedRp).toBe(0n);
      } else {
        expect(b.lockedRp).toBe(1_000n);
        await review.reject({
          actorId: admin,
          withdrawalId: w.id,
          reason: "Test cleanup",
        });
      }
    }
    expect(await balance()).toMatchObject({
      availableRp: 100_000n,
      lockedRp: 0n,
    });
    expect(await wallet.reconcile()).toEqual([]);
  });

  it("mark paid racing reject: exactly one wins, and the RP goes the matching way", async () => {
    for (let i = 0; i < 5; i++) {
      const w = await sell(1_000n);
      await review.claim({ actorId: admin, withdrawalId: w.id });
      const before = await balance();
      const [p, r] = await Promise.allSettled([
        review.markPaid({
          actorId: admin,
          withdrawalId: w.id,
          payoutRef: ref(),
        }),
        review.reject({
          actorId: admin,
          withdrawalId: w.id,
          reason: "Bank bounced",
        }),
      ]);
      expect([p.status, r.status].sort()).toEqual(["fulfilled", "rejected"]);
      const after = await balance();
      expect(after.lockedRp).toBe(before.lockedRp - 1_000n);
      expect(after.availableRp).toBe(
        before.availableRp + (r.status === "fulfilled" ? 1_000n : 0n),
      );
    }
    expect(await wallet.reconcile()).toEqual([]);
  });

  it("20 parallel mark-paids → exactly one debit", async () => {
    const w = await sell(1_000n);
    await review.claim({ actorId: admin, withdrawalId: w.id });
    const results = await Promise.allSettled(
      Array.from({ length: 20 }, () =>
        review.markPaid({
          actorId: admin,
          withdrawalId: w.id,
          payoutRef: ref(),
        }),
      ),
    );
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    for (const r of results)
      if (r.status === "rejected")
        expect(r.reason).toBeInstanceOf(InvalidTransitionError);
    const debits = await testDb.ledgerEntry.count({
      where: { referenceId: w.id, kind: "WITHDRAWAL_DEBIT" },
    });
    expect(debits).toBe(1);
  });

  it("hand back → another admin picks up → paid: RP stayed locked, exactly one debit (P10)", async () => {
    const w = await sell(1_000n);
    await review.claim({ actorId: admin, withdrawalId: w.id });
    const back = await review.release({
      actorId: admin,
      withdrawalId: w.id,
      override: false,
    });
    expect(back).toMatchObject({ status: "PENDING", claimedById: null });
    expect(await balance()).toMatchObject({
      availableRp: 99_000n,
      lockedRp: 1_000n,
    });

    await review.claim({ actorId: admin2, withdrawalId: w.id });
    await review.markPaid({
      actorId: admin2,
      withdrawalId: w.id,
      payoutRef: ref(),
    });
    expect(await balance()).toMatchObject({
      availableRp: 99_000n,
      lockedRp: 0n,
    });
    expect(
      await testDb.ledgerEntry.count({
        where: { referenceId: w.id, kind: "WITHDRAWAL_DEBIT" },
      }),
    ).toBe(1);
    expect(
      await testDb.auditLog.count({
        where: { entityId: w.id, action: "withdrawal.release" },
      }),
    ).toBe(1);
  });

  it("hand back racing mark paid (10 each, in parallel) → exactly one wins, never both", async () => {
    const w = await sell(1_000n);
    await review.claim({ actorId: admin, withdrawalId: w.id });
    const results = await Promise.allSettled(
      Array.from({ length: 20 }, (_, i) =>
        i % 2
          ? review.release({
              actorId: admin,
              withdrawalId: w.id,
              override: false,
            })
          : review.markPaid({
              actorId: admin,
              withdrawalId: w.id,
              payoutRef: ref(),
            }),
      ),
    );
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    for (const r of results)
      if (r.status === "rejected")
        expect(r.reason).toBeInstanceOf(InvalidTransitionError);

    const row = await testDb.withdrawal.findUniqueOrThrow({
      where: { id: w.id },
    });
    const debits = await testDb.ledgerEntry.count({
      where: { referenceId: w.id, kind: "WITHDRAWAL_DEBIT" },
    });
    if (row.status === "PAID") {
      expect(debits).toBe(1);
      expect(await balance()).toMatchObject({ lockedRp: 0n });
    } else {
      expect(row.status).toBe("PENDING");
      expect(debits).toBe(0);
      expect(await balance()).toMatchObject({ lockedRp: 1_000n });
    }
  });

  it("hand back after paid is refused and changes nothing", async () => {
    const w = await sell(1_000n);
    await review.claim({ actorId: admin, withdrawalId: w.id });
    await review.markPaid({
      actorId: admin,
      withdrawalId: w.id,
      payoutRef: ref(),
    });
    await expect(
      review.release({ actorId: admin2, withdrawalId: w.id, override: true }),
    ).rejects.toThrow("This sell was already paid");
    expect(
      (await testDb.withdrawal.findUniqueOrThrow({ where: { id: w.id } }))
        .status,
    ).toBe("PAID");
  });

  it("a payout reference can't be used on two sells", async () => {
    const other = await createTestUser();
    await fund(other, 2_000n);
    const otherPm = await usableMethod(other);
    const a = await sell(1_000n);
    const b = await sell(1_000n, other, otherPm);
    for (const w of [a, b])
      await review.claim({ actorId: admin, withdrawalId: w.id });
    await review.markPaid({
      actorId: admin,
      withdrawalId: a.id,
      payoutRef: "SAME123456",
    });
    await expect(
      review.markPaid({
        actorId: admin,
        withdrawalId: b.id,
        payoutRef: "same 123456",
      }),
    ).rejects.toBeInstanceOf(ConflictError);
    expect((await balance(other)).lockedRp).toBe(1_000n); // still locked, nothing debited
  });

  it("only the claimer can finish; nobody handles their own sell", async () => {
    const w = await sell(1_000n);
    await expect(
      review.claim({ actorId: user, withdrawalId: w.id }),
    ).rejects.toBeInstanceOf(ForbiddenError);
    await review.claim({ actorId: admin, withdrawalId: w.id });
    await expect(
      review.markPaid({
        actorId: admin2,
        withdrawalId: w.id,
        payoutRef: ref(),
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);
    await expect(
      review.reject({
        actorId: admin2,
        withdrawalId: w.id,
        reason: "Not mine",
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("₹10,000 and up needs a second admin before mark paid (maker-checker)", async () => {
    const w = await sell(10_527n); // floor(10527 × 95) = 1,000,065 paise ≥ ₹10,000
    expect(w.inrPaise).toBeGreaterThanOrEqual(1_000_000n);
    await review.claim({ actorId: admin, withdrawalId: w.id });
    await expect(
      review.markPaid({ actorId: admin, withdrawalId: w.id, payoutRef: ref() }),
    ).rejects.toBeInstanceOf(ForbiddenError);
    await expect(
      review.approve({ actorId: admin, withdrawalId: w.id }),
    ).rejects.toThrow("a different admin must approve"); // the claimer can't approve their own
    await expect(
      review.approve({ actorId: user, withdrawalId: w.id }),
    ).rejects.toBeInstanceOf(ForbiddenError); // nor the seller
    await review.approve({ actorId: admin2, withdrawalId: w.id });
    const paid = await review.markPaid({
      actorId: admin,
      withdrawalId: w.id,
      payoutRef: ref(),
    });
    expect(paid.approvedById).toBe(admin2);
  });

  it("is all-or-nothing: a failing notification undoes the payment and the debit", async () => {
    const w = await sell(1_000n);
    await review.claim({ actorId: admin, withdrawalId: w.id });
    const failing = makeWithdrawalReview({
      ...deps,
      notify: async () => {
        throw new Error("boom");
      },
    });
    await expect(
      failing.markPaid({
        actorId: admin,
        withdrawalId: w.id,
        payoutRef: ref(),
      }),
    ).rejects.toThrow("boom");
    expect(
      (await testDb.withdrawal.findUniqueOrThrow({ where: { id: w.id } }))
        .status,
    ).toBe("PROCESSING");
    expect(await balance()).toMatchObject({ lockedRp: 1_000n });
    expect(
      await testDb.auditLog.count({ where: { action: "withdrawal.paid" } }),
    ).toBe(0);
  });

  it("the database refuses rows that break the rules, even without the app", async () => {
    const w = await sell(1_000n);
    await expect(
      testDb.withdrawal.update({
        where: { id: w.id },
        data: { status: "PAID" },
      }),
    ).rejects.toThrow(); // PAID needs payoutRef, paidAt, claimer
    await expect(
      testDb.withdrawal.update({
        where: { id: w.id },
        data: { inrPaise: -1n },
      }),
    ).rejects.toThrow();
  });

  // DATABASE.md invariant 3: locked RP = sum of open sells; each PAID sell has one debit.
  it("invariant: after a random mix, locked RP equals open sells and ledger matches", async () => {
    const users = await Promise.all(Array.from({ length: 6 }, createTestUser));
    await Promise.all(users.map((u) => fund(u, 5_000n)));
    const methods = await Promise.all(users.map(usableMethod));
    for (let round = 0; round < 3; round++) {
      const sells = await Promise.allSettled(
        users.map((u, i) =>
          sell(BigInt(100 + ((round * 7 + i * 13) % 900)), u, methods[i]),
        ),
      );
      await Promise.allSettled(
        sells.map(async (s, i) => {
          if (s.status !== "fulfilled") return;
          const w = s.value;
          const pick = (round + i) % 3;
          if (pick === 0)
            return cancel({ userId: users[i]!, withdrawalId: w.id });
          await review.claim({ actorId: admin, withdrawalId: w.id });
          return pick === 1
            ? review.markPaid({
                actorId: admin,
                withdrawalId: w.id,
                payoutRef: ref(),
              })
            : review.reject({
                actorId: admin,
                withdrawalId: w.id,
                reason: "Mixed test",
              });
        }),
      );
    }
    for (const u of users) {
      const open = await testDb.withdrawal.aggregate({
        where: { userId: u, status: { in: ["PENDING", "PROCESSING"] } },
        _sum: { rpAmount: true },
      });
      expect((await balance(u)).lockedRp).toBe(open._sum.rpAmount ?? 0n);
    }
    const paid = await testDb.withdrawal.findMany({
      where: { status: "PAID" },
    });
    for (const w of paid)
      expect(
        await testDb.ledgerEntry.count({
          where: { referenceId: w.id, kind: "WITHDRAWAL_DEBIT" },
        }),
      ).toBe(1);
    expect(
      await testDb.ledgerEntry.count({
        where: {
          kind: "WITHDRAWAL_DEBIT",
          referenceId: { notIn: paid.map((w) => w.id) },
        },
      }),
    ).toBe(0);
    expect(await wallet.reconcile()).toEqual([]);
  });

  it("queries: the owner sees their sell, others don't; the queue lists by status", async () => {
    const w = await sell(1_000n);
    expect((await queries.getUserWithdrawal(user, w.id))?.id).toBe(w.id);
    expect(await queries.getUserWithdrawal(admin, w.id)).toBeNull();
    expect((await queries.listUserWithdrawals(user)).map((x) => x.id)).toEqual([
      w.id,
    ]);
    const queue = await queries.listWithdrawalsForReview("PENDING");
    expect(queue.items.map((x) => x.id)).toEqual([w.id]);
    expect(queue.items[0]!.user.name).toBe("Int Test");
    expect((await queries.listWithdrawalsForReview("PAID")).items).toEqual([]);
  });
});
