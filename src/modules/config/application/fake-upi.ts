// Test-only: in-memory UPI accounts and audit log. The transaction really rolls back on a throw,
// so "no stray audit row" is testable here; the unique index itself is proven on Postgres.
import { ConflictError } from "@/core/errors";
import type { RateLimiter } from "@/core/rate-limiter";
import type { Tx, UnitOfWork } from "@/core/unit-of-work";
import type { RecordAudit, UpiAccountRecord, UpiAccountRepo } from "./ports";

type State = {
  accounts: Map<string, UpiAccountRecord>;
  audits: Parameters<RecordAudit>[1][];
  seq: number;
};

const TX = {} as Tx;

export class FakeUpi {
  state: State = { accounts: new Map(), audits: [], seq: 0 };
  blocked = false;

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
    this.state.audits.push(entry);
  };

  repo: UpiAccountRepo = {
    insert: async (_tx, a) => {
      for (const existing of this.state.accounts.values())
        if (existing.upiId === a.upiId)
          throw new ConflictError(
            existing.removedAt
              ? "This UPI ID was removed earlier. Restore it from the Removed list."
              : "This UPI ID is already added. Switch it on instead.",
          );
      const row = {
        ...a,
        id: `upi_${++this.state.seq}`,
        active: true,
        removedAt: null,
      };
      this.state.accounts.set(row.id, row);
      return { ...row };
    },
    find: async (_tx, id) => {
      const row = this.state.accounts.get(id);
      return row ? { ...row } : null;
    },
    update: async (_tx, id, set) => {
      const row = this.state.accounts.get(id);
      if (!row) throw new Error(`fake: no account ${id}`);
      Object.assign(row, set);
      return { ...row };
    },
  };
}
