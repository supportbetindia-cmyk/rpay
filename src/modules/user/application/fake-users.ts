// Test-only: in-memory users, audit log and session revokes. The transaction rolls back on a throw.
import type { RateLimiter } from "@/core/rate-limiter";
import type { Tx, UnitOfWork } from "@/core/unit-of-work";
import type {
  RecordAudit,
  RevokeSessions,
  UserRecord,
  UserRepo,
} from "./ports";

type Row = UserRecord & {
  banReason: string | null;
  banExpires: null;
};

type State = {
  users: Map<string, Row>;
  audits: Parameters<RecordAudit>[1][];
};

const TX = {} as Tx;

export class FakeUsers {
  state: State = { users: new Map(), audits: [] };
  revoked: string[] = [];
  blocked = false;
  failRevoke = false;
  /** Simulates another admin changing the user between our read and our update. */
  raceOnUpdate = false;

  add(id: string, role: string | null, banned = false): void {
    this.state.users.set(id, {
      id,
      role,
      banned,
      banReason: banned ? "earlier" : null,
      banExpires: null,
    });
  }

  user(id: string): Row {
    const u = this.state.users.get(id);
    if (!u) throw new Error(`fake: no user ${id}`);
    return u;
  }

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

  revokeSessions: RevokeSessions = async (userId) => {
    if (this.failRevoke) throw new Error("redis down");
    this.revoked.push(userId);
  };

  repo: UserRepo = {
    find: async (_tx, id) => {
      const u = this.state.users.get(id);
      return u ? { id: u.id, role: u.role, banned: u.banned } : null;
    },
    update: async (_tx, id, expected, set) => {
      const u = this.state.users.get(id);
      if (this.raceOnUpdate || !u) return false;
      if (u.role !== expected.role || u.banned !== expected.banned)
        return false;
      Object.assign(u, set);
      return true;
    },
  };
}
