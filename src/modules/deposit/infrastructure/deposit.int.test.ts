import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  ConflictError,
  ForbiddenError,
  InvalidTransitionError,
  UnavailableError,
} from "@/core/errors";
import { istDayStart } from "@/core/time";
import type { RateLimiter } from "@/core/rate-limiter";
import { makePrismaUnitOfWork } from "@/lib/unit-of-work";
import { record } from "@/modules/audit/infrastructure/prisma-audit";
import type { Tx } from "@/core/unit-of-work";
import { makePrismaConfig } from "@/modules/config/infrastructure/prisma-config";
import { notify } from "@/modules/notification/infrastructure/prisma-notification";
import { makeWalletService } from "@/modules/wallet/application/wallet-service";
import { makePrismaWalletRepo } from "@/modules/wallet/infrastructure/prisma-wallet-repo";
import { createTestUser, resetTables, testDb } from "@/test/test-db";
import { makeApproveDeposit } from "../application/approve-deposit";
import { makeCancelDeposit } from "../application/cancel-deposit";
import { makeCreateDeposit } from "../application/create-deposit";
import type { Notify } from "../application/ports";
import { makeRejectDeposit } from "../application/reject-deposit";
import { makeSubmitUtr } from "../application/submit-utr";
import { makeDepositQueries } from "./prisma-deposit-queries";
import { makePrismaDepositRepo } from "./prisma-deposit-repo";

// The whole buy flow on real Postgres (Neon test branch): use cases → repos → SQL → constraints.
// Only the rate limiter is faked (it has its own Redis test).
const wallet = makeWalletService({ repo: makePrismaWalletRepo(testDb) });
let clock = new Date();
const config = makePrismaConfig(testDb);
const deps = {
  uow: makePrismaUnitOfWork(testDb),
  repo: makePrismaDepositRepo(),
  config: { ...config, isBuyingPaused: (tx: Tx) => config.isPaused("buy", tx) },
  wallet,
  audit: record,
  notify: notify as Notify,
  limiter: {
    hit: async () => ({ allowed: true, retryAfterSec: 0 }),
  } satisfies RateLimiter,
  now: () => clock,
};
const create = makeCreateDeposit(deps);
const submit = makeSubmitUtr(deps);
const cancel = makeCancelDeposit(deps);
const approve = makeApproveDeposit(deps);
const reject = makeRejectDeposit(deps);

let user: string;
let admin: string;
let utrSeq = 0;
const nextUtr = () => String(100_000_000_000 + ++utrSeq);

beforeEach(async () => {
  await resetTables();
  clock = new Date();
  [user, admin] = await Promise.all([createTestUser(), createTestUser()]);
  await testDb.rate.create({ data: { buyRate: "1.0000", sellRate: "0.9500" } });
  await testDb.upiAccount.create({
    data: { upiId: "int@nopsp", payeeName: "Int", dailyCapPaise: 500_000_000n },
  });
});
afterAll(async () => {
  await resetTables();
  await testDb.$disconnect();
});

/** A user with an order under review. */
async function submitted(userId = user, rp = 500n) {
  const d = await create({ userId, amount: { rp } });
  return submit({ userId, depositId: d.id, utr: nextUtr() });
}

const balance = (userId = user) => wallet.getBalance(userId);

describe("buy flow on Postgres", () => {
  it("create → submit UTR → approve credits the wallet once, with audit and notification", async () => {
    const d = await create({ userId: user, amount: { rp: 1_500n } });
    expect(d).toMatchObject({
      status: "AWAITING_PAYMENT",
      inrPaise: 150_000n,
      rate: 10_000n,
    });
    expect(d.reference).toMatch(/^RP[0-9A-HJKMNP-TV-Z]{8}$/);

    await submit({ userId: user, depositId: d.id, utr: "4021 8836 1170" });
    const approved = await approve({
      actorId: admin,
      depositId: d.id,
      ip: "203.0.113.7",
    });

    expect(approved).toMatchObject({
      status: "APPROVED",
      utr: "402188361170",
      reviewedById: admin,
    });
    expect(await balance()).toEqual({ availableRp: 1_500n, lockedRp: 0n });
    expect(await testDb.auditLog.findFirstOrThrow()).toMatchObject({
      actorId: admin,
      action: "deposit.approve",
      entityId: d.id,
      ip: "203.0.113.7",
    });
    expect(await testDb.notification.findFirstOrThrow()).toMatchObject({
      userId: user,
      title: "RP added",
    });
    expect(await wallet.reconcile()).toEqual([]);
  });

  it("paused buying refuses new orders, but an open order can still be approved (P7)", async () => {
    const open = await submitted();
    await testDb.appSetting.create({
      data: { key: "buying_paused", value: true },
    });

    await expect(
      create({ userId: admin, amount: { rp: 500n } }),
    ).rejects.toThrow("Buying is paused right now");
    expect(await testDb.deposit.count()).toBe(1);

    await approve({ actorId: admin, depositId: open.id });
    expect((await balance()).availableRp).toBe(500n);
  });

  it("20 parallel approves → exactly one credit; the other 19 are 'already reviewed'", async () => {
    const d = await submitted();
    const results = await Promise.allSettled(
      Array.from({ length: 20 }, () =>
        approve({ actorId: admin, depositId: d.id }),
      ),
    );

    const ok = results.filter((r) => r.status === "fulfilled");
    const failed = results.flatMap((r) =>
      r.status === "rejected" ? [r.reason] : [],
    );
    expect(ok).toHaveLength(1);
    expect(failed).toHaveLength(19);
    for (const e of failed) expect(e).toBeInstanceOf(InvalidTransitionError);
    expect(await balance()).toEqual({ availableRp: 500n, lockedRp: 0n });
    expect(await testDb.ledgerEntry.count()).toBe(1);
    expect(await testDb.auditLog.count()).toBe(1);
  }, 60_000);

  it("approve racing reject: exactly one wins, and money moves only if approve won", async () => {
    for (let i = 0; i < 5; i++) {
      const d = await submitted();
      const [a, r] = await Promise.allSettled([
        approve({ actorId: admin, depositId: d.id }),
        reject({ actorId: admin, depositId: d.id, reason: "Not on statement" }),
      ]);
      expect([a.status, r.status].sort()).toEqual(["fulfilled", "rejected"]);
      const row = await testDb.deposit.findUniqueOrThrow({
        where: { id: d.id },
      });
      const credits = await testDb.ledgerEntry.count({
        where: { referenceId: d.id },
      });
      expect(credits).toBe(row.status === "APPROVED" ? 1 : 0);
    }
  }, 60_000);

  it("20 users submitting the same UTR at once → exactly one accepted", async () => {
    const users = await Promise.all(Array.from({ length: 20 }, createTestUser));
    const orders = await Promise.all(
      users.map((u) => create({ userId: u, amount: { rp: 500n } })),
    );

    const results = await Promise.allSettled(
      orders.map((d, i) =>
        submit({ userId: users[i]!, depositId: d.id, utr: "555566667777" }),
      ),
    );

    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    for (const r of results)
      if (r.status === "rejected")
        expect(r.reason).toBeInstanceOf(ConflictError);
    expect(await testDb.deposit.count({ where: { utr: "555566667777" } })).toBe(
      1,
    );
  }, 60_000);

  it("a rejected UTR is burned forever", async () => {
    const d = await create({ userId: user, amount: { rp: 500n } });
    await submit({ userId: user, depositId: d.id, utr: "777788889999" });
    await reject({
      actorId: admin,
      depositId: d.id,
      reason: "Amount mismatch",
    });

    const again = await create({ userId: user, amount: { rp: 500n } });
    await expect(
      submit({ userId: user, depositId: again.id, utr: "7777-8888-9999" }),
    ).rejects.toThrow("This UTR has already been used");
  });

  it("parallel creates by one user → exactly one open order", async () => {
    const results = await Promise.allSettled(
      Array.from({ length: 10 }, () =>
        create({ userId: user, amount: { rp: 500n } }),
      ),
    );
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(
      await testDb.deposit.count({
        where: { userId: user, status: "AWAITING_PAYMENT" },
      }),
    ).toBe(1);
  }, 60_000);

  it("an expired order is saved as EXPIRED when the UTR comes too late, and frees the slot", async () => {
    const d = await create({ userId: user, amount: { rp: 500n } });
    clock = new Date(d.expiresAt.getTime() + 1);

    await expect(
      submit({ userId: user, depositId: d.id, utr: nextUtr() }),
    ).rejects.toThrow("This order expired");
    expect(
      (await testDb.deposit.findUniqueOrThrow({ where: { id: d.id } })).status,
    ).toBe("EXPIRED");
    await expect(
      create({ userId: user, amount: { rp: 500n } }),
    ).resolves.toMatchObject({
      status: "AWAITING_PAYMENT",
    });
  });

  it("daily limit counts real orders", async () => {
    await submitted(user, 40_000n); // ₹40,000 under review
    await expect(
      create({ userId: user, amount: { rp: 10_001n } }),
    ).rejects.toThrow("You can buy ₹10,000.00 more today");
  });

  it("is all-or-nothing on Postgres: a failing notification undoes the approval and the credit", async () => {
    const d = await submitted();
    const failing = makeApproveDeposit({
      ...deps,
      notify: async () => {
        throw new Error("notification insert failed");
      },
    });

    await expect(failing({ actorId: admin, depositId: d.id })).rejects.toThrow(
      "notification",
    );
    expect(
      (await testDb.deposit.findUniqueOrThrow({ where: { id: d.id } })).status,
    ).toBe("UNDER_REVIEW");
    expect(await balance()).toEqual({ availableRp: 0n, lockedRp: 0n });
    expect(await testDb.auditLog.count()).toBe(0);
  });

  it("an admin can't approve or reject their own deposit (D13), but another admin can", async () => {
    const d = await submitted(user);
    await expect(approve({ actorId: user, depositId: d.id })).rejects.toThrow(
      ForbiddenError,
    );
    await expect(
      reject({ actorId: user, depositId: d.id, reason: "Self review" }),
    ).rejects.toThrow(ForbiddenError);
    expect(await balance()).toEqual({ availableRp: 0n, lockedRp: 0n });

    await approve({ actorId: admin, depositId: d.id });
    expect(await balance()).toEqual({ availableRp: 500n, lockedRp: 0n });
  });

  it("cancel closes only the owner's open order", async () => {
    const d = await create({ userId: user, amount: { rp: 500n } });
    await expect(cancel({ userId: admin, depositId: d.id })).rejects.toThrow(
      "Order not found",
    );
    await expect(
      cancel({ userId: user, depositId: d.id }),
    ).resolves.toMatchObject({
      status: "CANCELLED",
    });
  });

  it("the database refuses rows that break the rules, even without the app", async () => {
    const d = await create({ userId: user, amount: { rp: 500n } });
    const set = (sql: string) =>
      testDb.$executeRawUnsafe(sql.replace(":id", d.id));
    await expect(
      set(`UPDATE deposit SET utr='12AB' WHERE id=':id'`),
    ).rejects.toThrow(/deposit_utr_format/);
    await expect(
      set(`UPDATE deposit SET status='UNDER_REVIEW' WHERE id=':id'`),
    ).rejects.toThrow(/deposit_utr_when_submitted/);
    await expect(
      set(
        `UPDATE deposit SET utr='123456789012', status='REJECTED' WHERE id=':id'`,
      ),
    ).rejects.toThrow(/deposit_reject_reason/);
    await expect(
      set(`UPDATE deposit SET "inrPaise"=0 WHERE id=':id'`),
    ).rejects.toThrow(/deposit_amounts_pos/);
    await expect(
      testDb.rate.create({ data: { buyRate: "1", sellRate: "1.5" } }),
    ).rejects.toThrow();
  });

  // DATABASE.md invariants 2 and 4, after a random mix of every action.
  it("invariants: each APPROVED deposit has exactly one credit, no other status has any; UTRs unique", async () => {
    const users = await Promise.all(Array.from({ length: 6 }, createTestUser));
    for (let round = 0; round < 4; round++) {
      await Promise.allSettled(
        users.map(async (u, i) => {
          const d = await create({
            userId: u,
            amount: { rp: BigInt(100 + i * 37 + round) },
          });
          const pick = (i + round) % 5;
          if (pick === 0) return cancel({ userId: u, depositId: d.id });
          await submit({ userId: u, depositId: d.id, utr: nextUtr() });
          if (pick === 1) return; // left under review
          if (pick === 2)
            return reject({
              actorId: admin,
              depositId: d.id,
              reason: "Mismatch",
            });
          return Promise.allSettled([
            approve({ actorId: admin, depositId: d.id }),
            approve({ actorId: admin, depositId: d.id }),
          ]);
        }),
      );
    }

    const deposits = await testDb.deposit.findMany();
    const credits = await testDb.ledgerEntry.groupBy({
      by: ["referenceId"],
      where: { kind: "DEPOSIT_CREDIT" },
      _count: true,
    });
    const creditCount = new Map(credits.map((c) => [c.referenceId, c._count]));
    expect(deposits.some((d) => d.status === "APPROVED")).toBe(true);
    for (const d of deposits) {
      expect(creditCount.get(d.id) ?? 0, `${d.status} ${d.id}`).toBe(
        d.status === "APPROVED" ? 1 : 0,
      );
    }
    const utrs = deposits.flatMap((d) => (d.utr ? [d.utr] : []));
    expect(new Set(utrs).size).toBe(utrs.length);
    expect(await wallet.reconcile()).toEqual([]);
  }, 120_000);
});

describe("UPI IDs from the deposit side (admin UPI screen)", () => {
  const queries = makeDepositQueries(testDb);
  const upiId = async () =>
    (
      await testDb.upiAccount.findUniqueOrThrow({
        where: { upiId: "int@nopsp" },
      })
    ).id;

  let refSeq = 0;
  /** A deposit row written directly, so status and times can be set freely. */
  async function row(
    status: "AWAITING_PAYMENT" | "UNDER_REVIEW" | "APPROVED" | "CANCELLED",
    inrPaise: bigint,
    at: { createdAt?: Date; expiresAt?: Date } = {},
  ) {
    await testDb.deposit.create({
      data: {
        reference: `RPINT${String(++refSeq).padStart(5, "0")}`,
        userId: await createTestUser(), // one open order per user
        status,
        rpAmount: inrPaise / 100n,
        inrPaise,
        rate: "1.0000",
        upiAccountId: await upiId(),
        utr:
          status === "UNDER_REVIEW" || status === "APPROVED" ? nextUtr() : null,
        expiresAt: at.expiresAt ?? new Date(clock.getTime() + 3_600_000),
        ...(at.createdAt && { createdAt: at.createdAt }),
      },
    });
  }

  it("upiStats: today's counted orders make 'used today'; unpaid-and-live plus under-review make 'open'", async () => {
    const yesterday = new Date(istDayStart(clock).getTime() - 3_600_000);
    await row("AWAITING_PAYMENT", 10_000n); //                          used, open
    await row("UNDER_REVIEW", 20_000n); //                              used, open
    await row("APPROVED", 30_000n); //                                  used
    await row("AWAITING_PAYMENT", 60_000n, {
      expiresAt: new Date(clock.getTime() - 1),
    }); // used, not open
    await row("CANCELLED", 40_000n); //                                 neither
    await row("APPROVED", 50_000n, { createdAt: yesterday }); //        neither (yesterday)

    const stats = await queries.upiStats(clock);

    expect(stats.get(await upiId())).toEqual({
      usedTodayPaise: 120_000n,
      openOrders: 2,
    });
  });

  it("with every UPI ID switched off, new buy orders are refused", async () => {
    await testDb.upiAccount.updateMany({ data: { active: false } });

    await expect(
      create({ userId: user, amount: { rp: 500n } }),
    ).rejects.toThrow(new UnavailableError("Buying is unavailable right now"));
  });

  it("switching a UPI ID off leaves open orders pointing at it, and they can still be paid", async () => {
    const d = await create({ userId: user, amount: { rp: 500n } });
    await testDb.upiAccount.updateMany({ data: { active: false } });

    const shown = await queries.getUserDeposit(user, d.id);
    expect(shown?.upiAccount.upiId).toBe("int@nopsp");
    await expect(
      submit({ userId: user, depositId: d.id, utr: nextUtr() }),
    ).resolves.toMatchObject({ status: "UNDER_REVIEW" });
  });
});
