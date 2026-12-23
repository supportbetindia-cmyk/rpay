import { beforeEach, describe, expect, it } from "vitest";
import { ConflictError, InsufficientBalanceError } from "@/core/errors";
import { rp } from "@/core/money";
import type { Tx } from "@/core/unit-of-work";
import type { Deltas } from "../domain/ledger";
import type { Balance, NewLedgerEntry, WalletRepo } from "./ports";
import { makeWalletService } from "./wallet-service";

/** In-memory stand-in for the Prisma repo. Money guarantees are proven against real Postgres in step 6. */
class FakeRepo implements WalletRepo {
  balances = new Map<string, Balance>();
  ledger: NewLedgerEntry[] = [];
  txSeen: Tx[] = [];

  async apply(tx: Tx, userId: string, d: Deltas) {
    this.txSeen.push(tx);
    const b = this.balances.get(userId) ?? { availableRp: 0n, lockedRp: 0n };
    const next = {
      availableRp: b.availableRp + d.available,
      lockedRp: b.lockedRp + d.locked,
    };
    if (next.availableRp < 0n || next.lockedRp < 0n) return null;
    this.balances.set(userId, next);
    return next;
  }

  async appendLedger(tx: Tx, entry: NewLedgerEntry) {
    this.txSeen.push(tx);
    const duplicate = this.ledger.some(
      (e) =>
        e.referenceType === entry.referenceType &&
        e.referenceId === entry.referenceId &&
        e.kind === entry.kind,
    );
    if (duplicate) throw new ConflictError("Already applied");
    this.ledger.push(entry);
  }

  async getBalance(userId: string) {
    return this.balances.get(userId) ?? { availableRp: 0n, lockedRp: 0n };
  }

  async findMismatches() {
    return [];
  }
}

const tx = {} as Tx; // opaque handle; the service only passes it through
let repo: FakeRepo;
let wallet: ReturnType<typeof makeWalletService>;

beforeEach(() => {
  repo = new FakeRepo();
  wallet = makeWalletService({ repo });
});

describe("credit", () => {
  it("adds to available and records a DEPOSIT_CREDIT entry with the balance after it", async () => {
    await expect(
      wallet.credit(tx, {
        userId: "u1",
        amount: rp(100n),
        depositId: "d1",
        actorId: "admin1",
      }),
    ).resolves.toEqual({ availableRp: 100n, lockedRp: 0n });

    expect(repo.ledger).toEqual([
      {
        userId: "u1",
        kind: "DEPOSIT_CREDIT",
        availableDelta: 100n,
        lockedDelta: 0n,
        availableAfter: 100n,
        lockedAfter: 0n,
        referenceType: "deposit",
        referenceId: "d1",
        actorId: "admin1",
      },
    ]);
  });

  it("records a null actor when none is given", async () => {
    await wallet.credit(tx, { userId: "u1", amount: rp(5n), depositId: "d1" });
    expect(repo.ledger[0]?.actorId).toBeNull();
  });

  it("passes the caller's transaction to every repo call", async () => {
    await wallet.credit(tx, { userId: "u1", amount: rp(5n), depositId: "d1" });
    expect(repo.txSeen).toEqual([tx, tx]);
  });
});

describe("lock / unlock / debit", () => {
  beforeEach(async () => {
    await wallet.credit(tx, {
      userId: "u1",
      amount: rp(100n),
      depositId: "d1",
    });
  });

  it("lock moves available to locked and references the withdrawal", async () => {
    await expect(
      wallet.lock(tx, { userId: "u1", amount: rp(60n), withdrawalId: "w1" }),
    ).resolves.toEqual({
      availableRp: 40n,
      lockedRp: 60n,
    });
    expect(repo.ledger.at(-1)).toMatchObject({
      kind: "WITHDRAWAL_LOCK",
      availableDelta: -60n,
      lockedDelta: 60n,
      referenceType: "withdrawal",
      referenceId: "w1",
      actorId: null,
    });
  });

  it("unlock moves it back, with the admin as actor", async () => {
    await wallet.lock(tx, {
      userId: "u1",
      amount: rp(60n),
      withdrawalId: "w1",
    });
    await expect(
      wallet.unlock(tx, {
        userId: "u1",
        amount: rp(60n),
        withdrawalId: "w1",
        actorId: "admin1",
      }),
    ).resolves.toEqual({ availableRp: 100n, lockedRp: 0n });
    expect(repo.ledger.at(-1)).toMatchObject({
      kind: "WITHDRAWAL_UNLOCK",
      actorId: "admin1",
    });
  });

  it("debit removes the locked RP from the wallet", async () => {
    await wallet.lock(tx, {
      userId: "u1",
      amount: rp(60n),
      withdrawalId: "w1",
    });
    await expect(
      wallet.debit(tx, { userId: "u1", amount: rp(60n), withdrawalId: "w1" }),
    ).resolves.toEqual({
      availableRp: 40n,
      lockedRp: 0n,
    });
    expect(repo.ledger.at(-1)).toMatchObject({
      kind: "WITHDRAWAL_DEBIT",
      availableDelta: 0n,
      lockedDelta: -60n,
    });
  });

  it("refuses to lock more than is available, and writes no ledger entry", async () => {
    const entriesBefore = repo.ledger.length;
    await expect(
      wallet.lock(tx, { userId: "u1", amount: rp(101n), withdrawalId: "w1" }),
    ).rejects.toThrow(new InsufficientBalanceError("Not enough available RP"));
    expect(repo.ledger).toHaveLength(entriesBefore);
    expect(await wallet.getBalance("u1")).toEqual({
      availableRp: 100n,
      lockedRp: 0n,
    });
  });

  it.each(["unlock", "debit"] as const)(
    "refuses to %s more than is locked",
    async (op) => {
      await wallet.lock(tx, {
        userId: "u1",
        amount: rp(10n),
        withdrawalId: "w1",
      });
      const entriesBefore = repo.ledger.length;
      await expect(
        wallet[op](tx, { userId: "u1", amount: rp(11n), withdrawalId: "w1" }),
      ).rejects.toThrow(new InsufficientBalanceError("Not enough locked RP"));
      expect(repo.ledger).toHaveLength(entriesBefore);
    },
  );

  it("lets a duplicate reference fail with ConflictError", async () => {
    await expect(
      wallet.credit(tx, { userId: "u1", amount: rp(100n), depositId: "d1" }),
    ).rejects.toThrow(ConflictError);
  });
});

describe("reads", () => {
  it("getBalance is zero for a user with no wallet", async () => {
    expect(await wallet.getBalance("nobody")).toEqual({
      availableRp: 0n,
      lockedRp: 0n,
    });
  });

  it("reconcile returns the repo's mismatches", async () => {
    expect(await wallet.reconcile()).toEqual([]);
  });
});
