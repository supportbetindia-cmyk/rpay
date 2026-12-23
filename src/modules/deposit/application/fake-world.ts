// Test-only: an in-memory stand-in for the database and the other modules.
// Its transaction really rolls back on a throw, so atomicity rules are testable here.
// The real guarantees (row locks, unique indexes) are proven on Postgres in step 6.
import { ConflictError } from "@/core/errors";
import { rate, type Rate } from "@/core/money";
import type { RateLimiter } from "@/core/rate-limiter";
import type { Tx, UnitOfWork } from "@/core/unit-of-work";
import type {
  ConfigPort,
  Deposit,
  DepositRepo,
  Notify,
  RecordAudit,
  WalletPort,
} from "./ports";

type State = {
  deposits: Map<string, Deposit>;
  credits: Parameters<WalletPort["credit"]>[1][];
  audits: Parameters<RecordAudit>[1][];
  notes: Parameters<Notify>[1][];
  seq: number;
};

const COUNTED = new Set(["AWAITING_PAYMENT", "UNDER_REVIEW", "APPROVED"]);
const TX = {} as Tx;

export class FakeWorld {
  state: State = {
    deposits: new Map(),
    credits: [],
    audits: [],
    notes: [],
    seq: 0,
  };
  clock = new Date("2026-12-22T06:30:00.000Z"); // 12:00 IST
  buyRate: Rate = rate(10_000n);
  accounts = [{ id: "upi_a", dailyCapPaise: 50_000_000n }];
  blockedKeys = new Set<string>();
  limiterKeys: string[] = [];
  failNotify = false;
  configCalls = 0;
  buyingPaused = false;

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
      this.limiterKeys.push(key);
      const allowed = !this.blockedKeys.has(key);
      return { allowed, retryAfterSec: allowed ? 0 : 30 };
    },
  };

  config: ConfigPort = {
    getCurrentRate: async () => {
      this.configCalls++;
      return { buy: this.buyRate };
    },
    listActiveUpiAccounts: async () => this.accounts,
    isBuyingPaused: async () => this.buyingPaused,
  };

  wallet: WalletPort = {
    credit: async (_tx, i) => {
      this.state.credits.push(i);
    },
  };

  audit: RecordAudit = async (_tx, entry) => {
    this.state.audits.push(entry);
  };

  notify: Notify = async (_tx, n) => {
    if (this.failNotify) throw new Error("notification insert failed");
    this.state.notes.push(n);
  };

  repo: DepositRepo = {
    insert: async (_tx, d) => {
      const open = [...this.state.deposits.values()].some(
        (x) => x.userId === d.userId && x.status === "AWAITING_PAYMENT",
      );
      if (open) throw new ConflictError("You already have an open order");
      const n = ++this.state.seq;
      const row: Deposit = {
        ...d,
        id: `dep_${n}`,
        reference: `RPTEST${n}`,
        status: "AWAITING_PAYMENT",
        utr: null,
        appTxnId: null,
        submittedAt: null,
        reviewedById: null,
        reviewedAt: null,
        rejectReason: null,
      };
      this.state.deposits.set(row.id, row);
      return { ...row };
    },

    expireStaleOpen: async (_tx, userId, now) => {
      for (const d of this.state.deposits.values()) {
        if (
          d.userId === userId &&
          d.status === "AWAITING_PAYMENT" &&
          d.expiresAt <= now
        )
          d.status = "EXPIRED";
      }
    },

    sumToday: async (_tx, userId, since) =>
      [...this.state.deposits.values()]
        .filter(
          (d) =>
            d.userId === userId &&
            COUNTED.has(d.status) &&
            d.createdAt >= since,
        )
        .reduce((sum, d) => sum + d.inrPaise, 0n),

    upiUsageSince: async (_tx, since) => {
      const used = new Map<string, bigint>();
      for (const d of this.state.deposits.values()) {
        if (COUNTED.has(d.status) && d.createdAt >= since)
          used.set(
            d.upiAccountId,
            (used.get(d.upiAccountId) ?? 0n) + d.inrPaise,
          );
      }
      return used;
    },

    transition: async (_tx, t) => {
      const d = this.state.deposits.get(t.id);
      if (!d || d.status !== t.from) return null;
      if (t.userId !== undefined && d.userId !== t.userId) return null;
      if (t.notOwnedBy !== undefined && d.userId === t.notOwnedBy) return null;
      if (t.notExpiredAt && !(d.expiresAt > t.notExpiredAt)) return null;
      const utr = t.set?.utr;
      if (utr && [...this.state.deposits.values()].some((x) => x.utr === utr))
        throw new ConflictError("This UTR has already been used");
      Object.assign(d, t.set, { status: t.to });
      return { ...d };
    },

    find: async (_tx, id) => {
      const d = this.state.deposits.get(id);
      return d ? { ...d } : null;
    },
  };

  deposit(id: string): Deposit {
    const d = this.state.deposits.get(id);
    if (!d) throw new Error(`no deposit ${id}`);
    return d;
  }

  /** Puts a row straight into the store (test setup only). */
  seed(partial: Partial<Deposit> & { userId: string }): Deposit {
    const n = ++this.state.seq;
    const row: Deposit = {
      id: `dep_${n}`,
      reference: `RPTEST${n}`,
      status: "AWAITING_PAYMENT",
      rpAmount: 500n,
      inrPaise: 50_000n,
      rate: rate(10_000n),
      upiAccountId: "upi_a",
      utr: null,
      appTxnId: null,
      submittedAt: null,
      reviewedById: null,
      reviewedAt: null,
      rejectReason: null,
      createdAt: this.clock,
      expiresAt: new Date(this.clock.getTime() + 24 * 3_600_000),
      ...partial,
    };
    this.state.deposits.set(row.id, row);
    return row;
  }
}
