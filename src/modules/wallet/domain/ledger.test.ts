import { describe, expect, it } from "vitest";
import { rp } from "@/core/money";
import { deltasFor, type LedgerKind } from "./ledger";

const amount = rp(60n);

describe("deltasFor", () => {
  it.each<[LedgerKind, bigint, bigint]>([
    ["DEPOSIT_CREDIT", 60n, 0n],
    ["WITHDRAWAL_LOCK", -60n, 60n],
    ["WITHDRAWAL_UNLOCK", 60n, -60n],
    ["WITHDRAWAL_DEBIT", 0n, -60n],
  ])("%s moves available by %s and locked by %s", (kind, available, locked) => {
    expect(deltasFor(kind, amount)).toEqual({ available, locked });
  });

  it("lock then unlock leaves the balances where they started", () => {
    const lock = deltasFor("WITHDRAWAL_LOCK", amount);
    const unlock = deltasFor("WITHDRAWAL_UNLOCK", amount);
    expect(lock.available + unlock.available).toBe(0n);
    expect(lock.locked + unlock.locked).toBe(0n);
  });

  it("credit, lock, debit: the RP leaves the wallet entirely", () => {
    const steps = (
      ["DEPOSIT_CREDIT", "WITHDRAWAL_LOCK", "WITHDRAWAL_DEBIT"] as const
    ).map((k) => deltasFor(k, amount));
    const total = steps.reduce((sum, d) => ({
      available: sum.available + d.available,
      locked: sum.locked + d.locked,
    }));
    expect(total).toEqual({ available: 0n, locked: 0n });
  });
});
