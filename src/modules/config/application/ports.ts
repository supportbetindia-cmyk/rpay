import type { Rate } from "@/core/money";
import type { Tx } from "@/core/unit-of-work";

export type UpiAccountRecord = {
  id: string;
  upiId: string;
  payeeName: string;
  dailyCapPaise: bigint;
  active: boolean;
  /** Set while removed: hidden and never picked (C8); Restore clears it. */
  removedAt: Date | null;
};

export interface UpiAccountRepo {
  /** Duplicate upiId → ConflictError (its message says if the existing one was removed). */
  insert(
    tx: Tx,
    a: Pick<UpiAccountRecord, "upiId" | "payeeName" | "dailyCapPaise">,
  ): Promise<UpiAccountRecord>;
  find(tx: Tx, id: string): Promise<UpiAccountRecord | null>;
  update(
    tx: Tx,
    id: string,
    set: {
      active?: boolean;
      dailyCapPaise?: bigint;
      payeeName?: string;
      removedAt?: Date | null;
    },
  ): Promise<UpiAccountRecord>;
}

export type RecordAudit = (
  tx: Tx,
  entry: {
    actorId: string;
    action: string;
    entityType: string;
    entityId: string;
    before?: Record<string, unknown> | undefined;
    after?: Record<string, unknown>;
    ip?: string | null | undefined;
    userAgent?: string | null | undefined;
  },
) => Promise<void>;

/** Who made the request; goes into the audit row. */
export type Admin = {
  actorId: string;
  ip?: string | null;
  userAgent?: string | null;
};

/** One counter per admin for every config change: UPI IDs, rates, switches (C7, P11). */
export const adminThrottleKey = (actorId: string) => `config:admin:${actorId}`;

export type PauseKey = "buying_paused" | "selling_paused";
export type RateRecord = { id: string; buy: Rate; sell: Rate };

export interface SettingsRepo {
  /** The latest rate row, or null before the seed. */
  currentRate(tx: Tx): Promise<RateRecord | null>;
  insertRate(
    tx: Tx,
    r: { buy: Rate; sell: Rate; createdById: string },
  ): Promise<RateRecord>;
  /** A missing row means not paused. */
  isPaused(tx: Tx, key: PauseKey): Promise<boolean>;
  setPaused(tx: Tx, key: PauseKey, paused: boolean): Promise<void>;
}
