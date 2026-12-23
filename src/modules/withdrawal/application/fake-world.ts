// Test-only: an in-memory stand-in for the database and the other modules. Its transaction
// really rolls back on a throw, and its wallet refuses to lock more than is available, so the
// atomicity rules are testable here. Row locks and unique indexes are proven on Postgres.
import {
  ConflictError,
  InsufficientBalanceError,
  NotFoundError,
} from "@/core/errors";
import { rate, type Rate } from "@/core/money";
import type { RateLimiter } from "@/core/rate-limiter";
import type { Tx, UnitOfWork } from "@/core/unit-of-work";
import type {
  ConfigPort,
  Notify,
  PayoutPort,
  PayoutSnapshot,
  RecordAudit,
  WalletPort,
  Withdrawal,
  WithdrawalRepo,
} from "./ports";

type Balance = { available: bigint; locked: bigint };
type State = {
  withdrawals: Map<string, Withdrawal>;
  balances: Map<string, Balance>;
  moves: {
    kind: "lock" | "unlock" | "debit";
    withdrawalId: string;
    amount: bigint;
    actorId?: string | undefined;
  }[];
  audits: Parameters<RecordAudit>[1][];
  notes: Parameters<Notify>[1][];
  seq: number;
};

const OPEN = new Set(["PENDING", "PROCESSING"]);
const COUNTED = new Set(["PENDING", "PROCESSING", "PAID"]);
const TX = {} as Tx;

export const BANK: PayoutSnapshot = {
  type: "BANK",
  holderName: "Asha Kumar",
  accountNumberEnc: "enc(123456789012)",
  accountLast4: "9012",
  ifsc: "HDFC0001234",
  upiId: null,
};

export class FakeWorld {
  state: State = {
    withdrawals: new Map(),
    balances: new Map(),
    moves: [],
    audits: [],
    notes: [],
    seq: 0,
  };
  clock = new Date("2026-12-23T06:30:00.000Z"); // 12:00 IST
  sellRate: Rate = rate(9_500n);
  sellingPaused = false;
  /** payoutMethodId → owner; anything else reads as not found. */
  payoutOwners = new Map<string, string>([["pm_1", "user_1"]]);
  coolingIds = new Set<string>();
  blockedKeys = new Set<string>();
  failNotify = false;

  now = () => this.clock;

  uow: UnitOfWork = {
    run: async (fn) => {
      const snapshot = structuredClone(this.state);
      try {
        return await fn(TX);
      } catch (error) {
        this.state = snapshot;
        throw error;
      }
    },
  };

  limiter: RateLimiter = {
    hit: async (key) => {
      const allowed = !this.blockedKeys.has(key);
      return { allowed, retryAfterSec: allowed ? 0 : 30 };
    },
  };

  config: ConfigPort = {
    getCurrentRate: async () => ({ sell: this.sellRate }),
    isSellingPaused: async () => this.sellingPaused,
  };

  payout: PayoutPort = {
    getUsable: async (_tx, userId, id) => {
      if (this.payoutOwners.get(id) !== userId)
        throw new NotFoundError("Payout method not found");
      if (this.coolingIds.has(id)) throw new Error("cooling"); // the real message is tested in payout-method
      return { ...BANK };
    },
  };

  balance(userId: string): Balance {
    let b = this.state.balances.get(userId);
    if (!b)
      this.state.balances.set(userId, (b = { available: 0n, locked: 0n }));
    return b;
  }

  wallet: WalletPort = {
    lock: async (_tx, i) => {
      const b = this.balance(i.userId);
      if (b.available < i.amount)
        throw new InsufficientBalanceError("Not enough available RP");
      b.available -= i.amount;
      b.locked += i.amount;
      this.state.moves.push({
        kind: "lock",
        withdrawalId: i.withdrawalId,
        amount: i.amount,
      });
    },
    unlock: async (_tx, i) => {
      const b = this.balance(i.userId);
      b.locked -= i.amount;
      b.available += i.amount;
      this.state.moves.push({
        kind: "unlock",
        withdrawalId: i.withdrawalId,
        amount: i.amount,
        actorId: i.actorId,
      });
    },
    debit: async (_tx, i) => {
      this.balance(i.userId).locked -= i.amount;
      this.state.moves.push({
        kind: "debit",
        withdrawalId: i.withdrawalId,
        amount: i.amount,
        actorId: i.actorId,
      });
    },
  };

  audit: RecordAudit = async (_tx, entry) => {
    this.state.audits.push(entry);
  };

  notify: Notify = async (_tx, n) => {
    if (this.failNotify) throw new Error("notification insert failed");
    this.state.notes.push(n);
  };

  repo: WithdrawalRepo = {
    insert: async (_tx, w) => {
      const open = [...this.state.withdrawals.values()].some(
        (x) => x.userId === w.userId && OPEN.has(x.status),
      );
      if (open) throw new ConflictError("You already have an open sell");
      const n = ++this.state.seq;
      const row: Withdrawal = {
        ...w,
        id: `wd_${n}`,
        reference: `WDTEST${n}`,
        status: "PENDING",
        claimedById: null,
        claimedAt: null,
        approvedById: null,
        approvedAt: null,
        payoutRef: null,
        paidAt: null,
        rejectedById: null,
        rejectReason: null,
        closedAt: null,
      };
      this.state.withdrawals.set(row.id, row);
      return structuredClone(row);
    },

    sumToday: async (_tx, userId, since) =>
      [...this.state.withdrawals.values()]
        .filter(
          (w) =>
            w.userId === userId &&
            COUNTED.has(w.status) &&
            w.createdAt >= since,
        )
        .reduce((sum, w) => sum + w.inrPaise, 0n),

    transition: async (_tx, t) => {
      const w = this.state.withdrawals.get(t.id);
      if (!w || !t.from.includes(w.status)) return null;
      if (t.userId !== undefined && w.userId !== t.userId) return null;
      if (t.notOwnedBy !== undefined && w.userId === t.notOwnedBy) return null;
      if (
        t.claimedBy !== undefined &&
        w.claimedById !== null &&
        w.claimedById !== t.claimedBy
      )
        return null;
      if (
        t.approvedIfAtLeast !== undefined &&
        w.inrPaise >= t.approvedIfAtLeast &&
        !w.approvedById
      )
        return null;
      const ref = t.set?.payoutRef;
      if (
        ref &&
        [...this.state.withdrawals.values()].some((x) => x.payoutRef === ref)
      )
        throw new ConflictError(
          "This payout reference is already recorded on another sell",
        );
      Object.assign(w, t.set, { status: t.to });
      return structuredClone(w);
    },

    approve: async (_tx, a) => {
      const w = this.state.withdrawals.get(a.id);
      if (
        !w ||
        w.status !== "PROCESSING" ||
        w.inrPaise < a.minPaise ||
        w.approvedById ||
        w.claimedById === a.actorId ||
        w.userId === a.actorId
      )
        return null;
      Object.assign(w, { approvedById: a.actorId, approvedAt: a.at });
      return structuredClone(w);
    },

    find: async (_tx, id) => {
      const w = this.state.withdrawals.get(id);
      return w ? structuredClone(w) : null;
    },
  };

  w(id: string): Withdrawal {
    const w = this.state.withdrawals.get(id);
    if (!w) throw new Error(`no withdrawal ${id}`);
    return w;
  }
}
