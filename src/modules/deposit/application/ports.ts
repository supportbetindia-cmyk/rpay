import type { Paise, Rate, Rp } from "@/core/money";
import type { Tx } from "@/core/unit-of-work";

export type DepositStatus =
  | "AWAITING_PAYMENT"
  | "UNDER_REVIEW"
  | "APPROVED"
  | "REJECTED"
  | "EXPIRED"
  | "CANCELLED";

export type Deposit = {
  id: string;
  reference: string;
  userId: string;
  status: DepositStatus;
  rpAmount: bigint;
  inrPaise: bigint;
  rate: Rate;
  upiAccountId: string;
  utr: string | null;
  appTxnId: string | null;
  submittedAt: Date | null;
  reviewedById: string | null;
  reviewedAt: Date | null;
  rejectReason: string | null;
  expiresAt: Date;
  createdAt: Date;
};

export type NewDeposit = {
  userId: string;
  rpAmount: Rp;
  inrPaise: Paise;
  rate: Rate;
  upiAccountId: string;
  createdAt: Date;
  expiresAt: Date;
};

/** A conditional status change: applies only if the row is still in `from` (and matches the extra guards). */
export type Transition = {
  id: string;
  from: DepositStatus;
  to: DepositStatus;
  set?: Partial<
    Pick<
      Deposit,
      | "utr"
      | "appTxnId"
      | "submittedAt"
      | "reviewedById"
      | "reviewedAt"
      | "rejectReason"
    >
  >;
  userId?: string; // only the owner
  notOwnedBy?: string; // never the owner (D13: no reviewing your own deposit)
  notExpiredAt?: Date; // only while expiresAt > this
};

export interface DepositRepo {
  /** Generates the reference. A second open order for the user → ConflictError. */
  insert(tx: Tx, d: NewDeposit): Promise<Deposit>;
  /** The user's AWAITING_PAYMENT orders whose time is up → EXPIRED, freeing the open slot. */
  expireStaleOpen(tx: Tx, userId: string, now: Date): Promise<void>;
  /** Paise of the user's open, under-review and approved orders created since `since`. */
  sumToday(tx: Tx, userId: string, since: Date): Promise<bigint>;
  /** Same statuses, per receiving UPI account. */
  upiUsageSince(tx: Tx, since: Date): Promise<Map<string, bigint>>;
  /** null = 0 rows matched. A UTR already used → ConflictError. */
  transition(tx: Tx, t: Transition): Promise<Deposit | null>;
  /** Only to explain why a transition matched nothing. */
  find(tx: Tx, id: string): Promise<Deposit | null>;
}

// What deposit needs from other modules: small, client-specific shapes (ISP).
// index.ts wires the real config/wallet/audit/notification functions; tests pass fakes.
export type ConfigPort = {
  getCurrentRate(tx: Tx): Promise<{ buy: Rate }>;
  /** Admin spec P7: the global "pause buying" switch. */
  isBuyingPaused(tx: Tx): Promise<boolean>;
  listActiveUpiAccounts(
    tx: Tx,
  ): Promise<{ id: string; dailyCapPaise: bigint }[]>;
};
export type WalletPort = {
  credit(
    tx: Tx,
    i: { userId: string; amount: Rp; depositId: string; actorId?: string },
  ): Promise<unknown>;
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
    ip?: string | null;
    userAgent?: string | null;
  },
) => Promise<void>;
export type Notify = (
  tx: Tx,
  n: { userId: string; title: string; body: string; href?: string },
) => Promise<void>;
export type Clock = () => Date;

/** Who made an admin request; goes into the audit row. */
export type RequestMeta = { ip?: string | null; userAgent?: string | null };
