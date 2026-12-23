// Test-only: in-memory payout methods with a rolling-back transaction and a readable fake cipher.
import { ConflictError } from "@/core/errors";
import type { RateLimiter } from "@/core/rate-limiter";
import type { Tx, UnitOfWork } from "@/core/unit-of-work";
import type {
  Cipher,
  PayoutMethod,
  PayoutMethodRepo,
  NewPayoutMethod,
} from "./ports";

const TX = {} as Tx;

export class FakePayout {
  rows = new Map<string, PayoutMethod>();
  hashes = new Map<string, string>(); // id → accountHash
  seq = 0;
  blocked = false;
  clock = new Date("2026-12-23T06:30:00.000Z"); // 12:00 IST
  now = () => this.clock;

  uow: UnitOfWork = {
    run: async (fn) => {
      const snapshot = structuredClone({
        rows: this.rows,
        hashes: this.hashes,
      });
      try {
        return await fn(TX);
      } catch (error) {
        ({ rows: this.rows, hashes: this.hashes } = snapshot);
        throw error;
      }
    },
  };

  limiter: RateLimiter = {
    hit: async () => ({ allowed: !this.blocked, retryAfterSec: 60 }),
  };

  cipher: Cipher = {
    encrypt: (plain) => `enc(${plain})`,
    hash: (value) => `hash(${value})`,
  };

  repo: PayoutMethodRepo = {
    insert: async (_tx, m: NewPayoutMethod) => {
      for (const r of this.rows.values())
        if (
          r.userId === m.userId &&
          this.hashes.get(r.id) === m.accountHash &&
          !r.disabledAt
        )
          throw new ConflictError("This account is already saved");
      const { accountHash, ...fields } = m;
      const row: PayoutMethod = {
        ...fields,
        id: `pm_${++this.seq}`,
        disabledAt: null,
        createdAt: this.clock,
      };
      this.rows.set(row.id, row);
      this.hashes.set(row.id, accountHash);
      return { ...row };
    },
    find: async (_tx, id) => {
      const r = this.rows.get(id);
      return r ? { ...r } : null;
    },
    disable: async (_tx, id, userId, at) => {
      const r = this.rows.get(id);
      if (!r || r.userId !== userId || r.disabledAt) return false;
      r.disabledAt = at;
      return true;
    },
  };
}
