import type { Role } from "@/core/roles";
import type { Tx } from "@/core/unit-of-work";

/** The fields user management reads and guards on. role null = USER (Better Auth default). */
export type UserRecord = { id: string; role: string | null; banned: boolean };

export type UserChange = {
  role?: Role;
  banned?: boolean;
  banReason?: string | null;
  banExpires?: null;
};

export interface UserRepo {
  find(tx: Tx, id: string): Promise<UserRecord | null>;
  /**
   * Conditional update: applies `set` only if role and banned still equal `expected`
   * (what the caller read). false = someone changed the user in between.
   */
  update(
    tx: Tx,
    id: string,
    expected: Pick<UserRecord, "role" | "banned">,
    set: UserChange,
  ): Promise<boolean>;
}

/** Admin spec P4: ends every session of the user. Runs after the commit. */
export type RevokeSessions = (userId: string) => Promise<void>;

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

/** Who is acting; actorRole comes from their session (requireRecentRole). */
export type Admin = {
  actorId: string;
  actorRole: Role;
  ip?: string | null;
  userAgent?: string | null;
};
