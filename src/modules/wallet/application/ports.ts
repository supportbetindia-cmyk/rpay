import type { Tx } from "@/core/unit-of-work";
import type { Deltas, LedgerKind } from "../domain/ledger";

export type Balance = { availableRp: bigint; lockedRp: bigint };

export type NewLedgerEntry = {
  userId: string;
  kind: LedgerKind;
  availableDelta: bigint;
  lockedDelta: bigint;
  availableAfter: bigint;
  lockedAfter: bigint;
  referenceType: "deposit" | "withdrawal";
  referenceId: string;
  actorId: string | null;
};

/** A user whose wallet row doesn't equal the sum of their ledger entries. */
export type Mismatch = { userId: string; wallet: Balance; ledger: Balance };

export interface WalletRepo {
  apply(tx: Tx, userId: string, deltas: Deltas): Promise<Balance | null>;
  /** Throws ConflictError if this (reference, kind) was already recorded. */
  appendLedger(tx: Tx, entry: NewLedgerEntry): Promise<void>;
  /** Zeros for a user who has no wallet yet. */
  getBalance(userId: string): Promise<Balance>;
  findMismatches(): Promise<Mismatch[]>;
}
