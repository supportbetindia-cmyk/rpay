import type { Rp } from "@/core/money";

export type LedgerKind =
  | "DEPOSIT_CREDIT"
  | "WITHDRAWAL_LOCK"
  | "WITHDRAWAL_UNLOCK"
  | "WITHDRAWAL_DEBIT";

export type Deltas = { available: bigint; locked: bigint };

/**
 * How each kind of entry moves the two balances (spec section 2). The only place
 * that knows the signs: the service and the repository just apply what this returns.
 */
export function deltasFor(kind: LedgerKind, amount: Rp): Deltas {
  switch (kind) {
    case "DEPOSIT_CREDIT":
      return { available: amount, locked: 0n };
    case "WITHDRAWAL_LOCK":
      return { available: -amount, locked: amount };
    case "WITHDRAWAL_UNLOCK":
      return { available: amount, locked: -amount };
    case "WITHDRAWAL_DEBIT":
      return { available: 0n, locked: -amount };
  }
}
