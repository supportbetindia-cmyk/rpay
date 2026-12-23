// Test-only: in-memory rates, switches and audit log. The transaction really rolls back on a throw.
import type { RateLimiter } from "@/core/rate-limiter";
import type { Tx, UnitOfWork } from "@/core/unit-of-work";
import type { PauseKey, RateRecord, RecordAudit, SettingsRepo } from "./ports";

type State = {
  rates: RateRecord[];
  paused: Partial<Record<PauseKey, boolean>>;
  audits: Parameters<RecordAudit>[1][];
};

const TX = {} as Tx;

export class FakeSettings {
  state: State = { rates: [], paused: {}, audits: [] };
  blocked = false;
  failAudit = false;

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
    hit: async () => ({ allowed: !this.blocked, retryAfterSec: 60 }),
  };

  audit: RecordAudit = async (_tx, entry) => {
    if (this.failAudit) throw new Error("audit insert failed");
    this.state.audits.push(entry);
  };

  repo: SettingsRepo = {
    currentRate: async () => this.state.rates.at(-1) ?? null,
    insertRate: async (_tx, r) => {
      const row = {
        id: `rate_${this.state.rates.length + 1}`,
        buy: r.buy,
        sell: r.sell,
      };
      this.state.rates.push(row);
      return { ...row };
    },
    isPaused: async (_tx, key) => this.state.paused[key] ?? false,
    setPaused: async (_tx, key, paused) => {
      this.state.paused[key] = paused;
    },
  };
}
