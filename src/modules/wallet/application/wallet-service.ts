import { InsufficientBalanceError } from "@/core/errors";
import type { Rp } from "@/core/money";
import type { Tx } from "@/core/unit-of-work";
import { deltasFor, type LedgerKind } from "../domain/ledger";
import type { Balance, NewLedgerEntry, WalletRepo } from "./ports";

type Move = {
  userId: string;
  amount: Rp;
  reference: Pick<NewLedgerEntry, "referenceType" | "referenceId">;
  actorId?: string | undefined;
};

export function makeWalletService({ repo }: { repo: WalletRepo }) {
  // Every operation: deltas → one conditional update → its ledger entry, all in the caller's tx.
  async function move(tx: Tx, kind: LedgerKind, m: Move): Promise<Balance> {
    const deltas = deltasFor(kind, m.amount);
    const after = await repo.apply(tx, m.userId, deltas);
    if (!after) {
      throw new InsufficientBalanceError(
        deltas.available < 0n
          ? "Not enough available RP"
          : "Not enough locked RP",
      );
    }
    await repo.appendLedger(tx, {
      userId: m.userId,
      kind,
      availableDelta: deltas.available,
      lockedDelta: deltas.locked,
      availableAfter: after.availableRp,
      lockedAfter: after.lockedRp,
      ...m.reference,
      actorId: m.actorId ?? null,
    });
    return after;
  }

  const deposit = (id: string) => ({
    referenceType: "deposit" as const,
    referenceId: id,
  });
  const withdrawal = (id: string) => ({
    referenceType: "withdrawal" as const,
    referenceId: id,
  });

  return {
    credit: (
      tx: Tx,
      i: { userId: string; amount: Rp; depositId: string; actorId?: string },
    ) => move(tx, "DEPOSIT_CREDIT", { ...i, reference: deposit(i.depositId) }),

    // Locking is the user's own action (creating a withdrawal), so there's no actor.
    lock: (tx: Tx, i: { userId: string; amount: Rp; withdrawalId: string }) =>
      move(tx, "WITHDRAWAL_LOCK", {
        ...i,
        reference: withdrawal(i.withdrawalId),
      }),

    unlock: (
      tx: Tx,
      i: { userId: string; amount: Rp; withdrawalId: string; actorId?: string },
    ) =>
      move(tx, "WITHDRAWAL_UNLOCK", {
        ...i,
        reference: withdrawal(i.withdrawalId),
      }),

    debit: (
      tx: Tx,
      i: { userId: string; amount: Rp; withdrawalId: string; actorId?: string },
    ) =>
      move(tx, "WITHDRAWAL_DEBIT", {
        ...i,
        reference: withdrawal(i.withdrawalId),
      }),

    getBalance: (userId: string) => repo.getBalance(userId),

    /** Empty array = every wallet matches its ledger. */
    reconcile: () => repo.findMismatches(),
  };
}
