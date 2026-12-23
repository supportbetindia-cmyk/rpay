import type { Paise, Rate, Rp } from "@/core/money";
import type { Tx } from "@/core/unit-of-work";

export type WithdrawalStatus =
  "PENDING" | "PROCESSING" | "PAID" | "REJECTED" | "CANCELLED";

/** Same shape as payout-method's PayoutSnapshot; declared here because modules don't share application files. */
export type PayoutSnapshot = {
  type: "BANK" | "UPI";
  holderName: string;
  accountNumberEnc: string | null;
  accountLast4: string | null;
  ifsc: string | null;
  upiId: string | null;
};

export type Withdrawal = {
  id: string;
  reference: string;
  userId: string;
  status: WithdrawalStatus;
  rpAmount: bigint;
  inrPaise: bigint;
  rate: Rate;
  payoutMethodId: string;
  payoutSnapshot: PayoutSnapshot;
  claimedById: string | null;
  claimedAt: Date | null;
  approvedById: string | null;
  approvedAt: Date | null;
  payoutRef: string | null;
  paidAt: Date | null;
  rejectedById: string | null;
  rejectReason: string | null;
  closedAt: Date | null;
  createdAt: Date;
};

export type NewWithdrawal = {
  userId: string;
  rpAmount: Rp;
  inrPaise: Paise;
  rate: Rate;
  payoutMethodId: string;
  payoutSnapshot: PayoutSnapshot;
  createdAt: Date;
};

/** A conditional status change: applies only if every guard still holds. */
export type Transition = {
  id: string;
  from: WithdrawalStatus[];
  to: WithdrawalStatus;
  set?: Partial<
    Pick<
      Withdrawal,
      | "claimedById"
      | "claimedAt"
      | "approvedById"
      | "approvedAt"
      | "payoutRef"
      | "paidAt"
      | "rejectedById"
      | "rejectReason"
      | "closedAt"
    >
  >;
  userId?: string; // only the owner
  notOwnedBy?: string; // never the owner (W12)
  claimedBy?: string; // if someone claimed it, only them (W9)
  approvedIfAtLeast?: bigint; // from this many paise, a second admin must have approved (W10)
};

export interface WithdrawalRepo {
  /** Generates the reference. A second open sell for the user → ConflictError. */
  insert(tx: Tx, w: NewWithdrawal): Promise<Withdrawal>;
  /** Paise of the user's pending, processing and paid sells created since `since`. */
  sumToday(tx: Tx, userId: string, since: Date): Promise<bigint>;
  /** null = 0 rows matched. A payout reference already used → ConflictError. */
  transition(tx: Tx, t: Transition): Promise<Withdrawal | null>;
  /** Second-admin approval: PROCESSING, at least `minPaise`, not yet approved, actor is neither claimer nor owner. */
  approve(
    tx: Tx,
    a: { id: string; actorId: string; at: Date; minPaise: bigint },
  ): Promise<Withdrawal | null>;
  /** Only to explain why a change matched nothing. */
  find(tx: Tx, id: string): Promise<Withdrawal | null>;
}

// What withdrawal needs from other modules: small, client-specific shapes (ISP).
export type ConfigPort = {
  getCurrentRate(tx: Tx): Promise<{ sell: Rate }>;
  /** Admin spec P7: the global "pause selling" switch. */
  isSellingPaused(tx: Tx): Promise<boolean>;
};
export type PayoutPort = {
  getUsable(
    tx: Tx,
    userId: string,
    id: string,
    at: Date,
  ): Promise<PayoutSnapshot>;
};
type Move = { userId: string; amount: Rp; withdrawalId: string };
export type WalletPort = {
  lock(tx: Tx, i: Move): Promise<unknown>;
  unlock(tx: Tx, i: Move & { actorId?: string }): Promise<unknown>;
  debit(tx: Tx, i: Move & { actorId?: string }): Promise<unknown>;
};
export type RecordAudit = (
  tx: Tx,
  entry: {
    actorId: string;
    action: string;
    entityType: string;
    entityId: string;
    before?: Record<string, unknown>;
    after?: Record<string, unknown>;
    ip?: string | null | undefined;
    userAgent?: string | null | undefined;
  },
) => Promise<void>;
export type Notify = (
  tx: Tx,
  n: { userId: string; title: string; body: string; href?: string },
) => Promise<void>;
export type Clock = () => Date;

/** Who made an admin request; goes into the audit row. */
export type RequestMeta = { ip?: string | null; userAgent?: string | null };
export type AdminInput = {
  actorId: string;
  withdrawalId: string;
} & RequestMeta;
