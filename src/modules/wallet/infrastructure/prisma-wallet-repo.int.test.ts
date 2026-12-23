import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { ConflictError, InsufficientBalanceError } from "@/core/errors";
import { rp } from "@/core/money";
import { makePrismaUnitOfWork } from "@/lib/unit-of-work";
import { createTestUser, resetTables, testDb } from "@/test/test-db";
import { makeWalletService } from "../application/wallet-service";
import { makePrismaWalletRepo } from "./prisma-wallet-repo";

// The whole stack on real Postgres (Neon test branch): service → repo → SQL → constraints.
const uow = makePrismaUnitOfWork(testDb);
const wallet = makeWalletService({ repo: makePrismaWalletRepo(testDb) });
const id = () => randomUUID();

let user: string;
beforeEach(async () => {
  await resetTables();
  user = await createTestUser();
});
afterAll(async () => {
  await resetTables();
  await testDb.$disconnect();
});

const credit = (amount: bigint, depositId = id(), userId = user) =>
  uow.run((tx) => wallet.credit(tx, { userId, amount: rp(amount), depositId }));
const lock = (amount: bigint, withdrawalId = id(), userId = user) =>
  uow.run((tx) =>
    wallet.lock(tx, { userId, amount: rp(amount), withdrawalId }),
  );
const unlock = (amount: bigint, withdrawalId: string, userId = user) =>
  uow.run((tx) =>
    wallet.unlock(tx, { userId, amount: rp(amount), withdrawalId }),
  );
const debit = (amount: bigint, withdrawalId: string, userId = user) =>
  uow.run((tx) =>
    wallet.debit(tx, { userId, amount: rp(amount), withdrawalId }),
  );

const ledgerRows = () => testDb.ledgerEntry.count({ where: { userId: user } });

describe("basic operations", () => {
  it("first credit creates the wallet, the next one adds, each entry stores the balance after it", async () => {
    expect(await wallet.getBalance(user)).toEqual({
      availableRp: 0n,
      lockedRp: 0n,
    });
    await credit(100n);
    await credit(50n);
    expect(await wallet.getBalance(user)).toEqual({
      availableRp: 150n,
      lockedRp: 0n,
    });

    const entries = await testDb.ledgerEntry.findMany({
      where: { userId: user },
      orderBy: { availableAfter: "asc" },
    });
    expect(
      entries.map((e) => [e.kind, e.availableDelta, e.availableAfter]),
    ).toEqual([
      ["DEPOSIT_CREDIT", 100n, 100n],
      ["DEPOSIT_CREDIT", 50n, 150n],
    ]);
  });

  it("lock → unlock returns to the start; lock → debit removes the RP", async () => {
    await credit(100n);
    const w1 = id();
    await lock(60n, w1);
    expect(await wallet.getBalance(user)).toEqual({
      availableRp: 40n,
      lockedRp: 60n,
    });
    await unlock(60n, w1);
    expect(await wallet.getBalance(user)).toEqual({
      availableRp: 100n,
      lockedRp: 0n,
    });

    const w2 = id();
    await lock(30n, w2);
    await debit(30n, w2);
    expect(await wallet.getBalance(user)).toEqual({
      availableRp: 70n,
      lockedRp: 0n,
    });
  });

  it("refuses to take more than there is, including from a user with no wallet", async () => {
    await expect(lock(1n)).rejects.toThrow(InsufficientBalanceError);
    await credit(10n);
    await expect(lock(11n)).rejects.toThrow(InsufficientBalanceError);
    const w = id();
    await lock(10n, w);
    await expect(unlock(11n, w)).rejects.toThrow(InsufficientBalanceError);
    await expect(debit(11n, w)).rejects.toThrow(InsufficientBalanceError);
    expect(await wallet.getBalance(user)).toEqual({
      availableRp: 0n,
      lockedRp: 10n,
    });
  });
});

describe("roadmap: concurrency", () => {
  it("20 parallel credits for the same deposit → exactly 1 credit", async () => {
    const depositId = id();
    const results = await Promise.allSettled(
      Array.from({ length: 20 }, () => credit(100n, depositId)),
    );

    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    for (const r of results.filter((r) => r.status === "rejected")) {
      expect((r as PromiseRejectedResult).reason).toBeInstanceOf(ConflictError);
    }
    expect(await wallet.getBalance(user)).toEqual({
      availableRp: 100n,
      lockedRp: 0n,
    });
    expect(await ledgerRows()).toBe(1);
  });

  it("20 parallel withdrawals of 60 from 100 → exactly 1 lock, never overdrawn", async () => {
    await credit(100n);
    const results = await Promise.allSettled(
      Array.from({ length: 20 }, () => lock(60n)),
    );

    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    for (const r of results.filter((r) => r.status === "rejected")) {
      expect((r as PromiseRejectedResult).reason).toBeInstanceOf(
        InsufficientBalanceError,
      );
    }
    expect(await wallet.getBalance(user)).toEqual({
      availableRp: 40n,
      lockedRp: 60n,
    });
    expect(await ledgerRows()).toBe(2); // the credit + one lock
  });
});

describe("atomicity", () => {
  it("an error after the credit inside the same transaction leaves no trace", async () => {
    await expect(
      uow.run(async (tx) => {
        await wallet.credit(tx, {
          userId: user,
          amount: rp(100n),
          depositId: id(),
        });
        throw new Error("e.g. the deposit status update failed");
      }),
    ).rejects.toThrow("status update failed");

    expect(await testDb.wallet.count({ where: { userId: user } })).toBe(0);
    expect(await ledgerRows()).toBe(0);
  });
});

describe("database backstops", () => {
  it("roadmap: UPDATE on the ledger throws, and so does DELETE", async () => {
    await credit(100n);
    const entry = await testDb.ledgerEntry.findFirstOrThrow({
      where: { userId: user },
    });
    await expect(
      testDb.ledgerEntry.update({
        where: { id: entry.id },
        data: { availableDelta: 999n },
      }),
    ).rejects.toThrow(/append-only/);
    await expect(
      testDb.ledgerEntry.delete({ where: { id: entry.id } }),
    ).rejects.toThrow(/append-only/);
  });

  it("a negative balance written with raw SQL is rejected by the CHECK", async () => {
    await credit(5n);
    await expect(
      testDb.$executeRaw`UPDATE wallet SET "availableRp" = -1 WHERE "userId" = ${user}`,
    ).rejects.toThrow(/wallet_available_nonneg/);
  });
});

describe("reconciliation", () => {
  it("stays clean after 200 random concurrent operations across 5 users", async () => {
    const users = [
      user,
      ...(await Promise.all(Array.from({ length: 4 }, createTestUser))),
    ];
    for (const u of users) await credit(500n, id(), u);

    const pick = <T>(xs: readonly T[]) =>
      xs[Math.floor(Math.random() * xs.length)]!;
    const amount = () => BigInt(1 + Math.floor(Math.random() * 120));
    // Thunks: nothing starts until its wave runs.
    const ops = Array.from({ length: 200 }, () => (): Promise<unknown> => {
      const u = pick(users);
      const w = id();
      switch (
        pick(["credit", "lock", "lockThenUnlock", "lockThenDebit"] as const)
      ) {
        case "credit":
          return credit(amount(), id(), u);
        case "lock":
          return lock(amount(), w, u);
        case "lockThenUnlock": {
          const a = amount();
          return lock(a, w, u).then(() => unlock(a, w, u));
        }
        case "lockThenDebit": {
          const a = amount();
          return lock(a, w, u).then(() => debit(a, w, u));
        }
      }
    });

    // Run in waves of 20 so the test measures correctness, not connection-pool queueing.
    const results: PromiseSettledResult<unknown>[] = [];
    for (let i = 0; i < ops.length; i += 20)
      results.push(
        ...(await Promise.allSettled(ops.slice(i, i + 20).map((op) => op()))),
      );

    // The only acceptable failure is "not enough RP"; anything else (timeouts, deadlocks) is a bug.
    for (const r of results) {
      if (r.status === "rejected")
        expect(r.reason).toBeInstanceOf(InsufficientBalanceError);
    }
    expect(
      results.filter((r) => r.status === "fulfilled").length,
    ).toBeGreaterThan(100);
    expect(await wallet.reconcile()).toEqual([]);

    // Rule W7 under concurrency: entries for one wallet are serialised by its row lock, so
    // each entry's balance before (after − delta) is the previous entry's balance after.
    // Order-free check: {befores} == {0} ∪ {afters} − {final balance}, per user.
    const key = (a: bigint, l: bigint) => `${a}/${l}`;
    for (const u of users) {
      const entries = await testDb.ledgerEntry.findMany({
        where: { userId: u },
      });
      const final = await wallet.getBalance(u);
      const befores = entries.map((e) =>
        key(e.availableAfter - e.availableDelta, e.lockedAfter - e.lockedDelta),
      );
      const afters = [
        key(0n, 0n),
        ...entries.map((e) => key(e.availableAfter, e.lockedAfter)),
      ];
      afters.splice(afters.indexOf(key(final.availableRp, final.lockedRp)), 1);
      expect(befores.sort()).toEqual(afters.sort());
    }
  }, 120_000);

  it("reports a wallet that was tampered with outside the ledger", async () => {
    await credit(100n);
    await testDb.$executeRaw`UPDATE wallet SET "availableRp" = "availableRp" + 1 WHERE "userId" = ${user}`;

    expect(await wallet.reconcile()).toEqual([
      {
        userId: user,
        wallet: { availableRp: 101n, lockedRp: 0n },
        ledger: { availableRp: 100n, lockedRp: 0n },
      },
    ]);
  });
});
