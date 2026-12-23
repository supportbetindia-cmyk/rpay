import {
  ForbiddenError,
  InvalidTransitionError,
  NotFoundError,
  UnavailableError,
  ValidationError,
} from "@/core/errors";
import { type RateLimiter, throttle } from "@/core/rate-limiter";
import { isRole, type Role } from "@/core/roles";
import type { UnitOfWork } from "@/core/unit-of-work";
import { canManage } from "../domain/rank";
import type {
  Admin,
  RecordAudit,
  RevokeSessions,
  UserChange,
  UserRecord,
  UserRepo,
} from "./ports";

type Deps = {
  uow: UnitOfWork;
  repo: UserRepo;
  audit: RecordAudit;
  revokeSessions: RevokeSessions;
  limiter: RateLimiter;
};

type Step = {
  set: UserChange;
  action: string;
  before: Record<string, unknown>;
  after: Record<string, unknown>;
};

type Target = Admin & { userId: string };

/** Suspend, unsuspend and change role (admin spec P2–P4, P8). Callers check ADMIN + recent sign-in. */
export function makeManageUser({
  uow,
  repo,
  audit,
  revokeSessions,
  limiter,
}: Deps) {
  /** Reads the user, checks rank, then updates only if role and banned are still what was read. */
  async function change(
    who: Target,
    newRole: Role | undefined,
    step: (u: UserRecord) => Step | null,
  ): Promise<void> {
    if (who.actorId === who.userId)
      throw new ForbiddenError("You can't change your own account");
    await throttle(limiter, `user:admin:${who.actorId}`, 30, 60);

    await uow.run(async (tx) => {
      const u = await repo.find(tx, who.userId);
      if (!u) throw new NotFoundError("User not found");
      const role = u.role ?? "USER";
      if (!isRole(role)) throw new ValidationError(`Unknown role "${role}"`);
      if (!canManage(who.actorRole, role, newRole))
        throw new ForbiddenError("You can only manage people below your role");

      const s = step(u);
      if (!s) return; // already so: nothing to change or log (P8)
      const updated = await repo.update(
        tx,
        u.id,
        { role: u.role, banned: u.banned },
        s.set,
      );
      if (!updated)
        throw new InvalidTransitionError(
          "This user just changed. Refresh and try again.",
        );
      await audit(tx, {
        actorId: who.actorId,
        action: s.action,
        entityType: "user",
        entityId: u.id,
        before: s.before,
        after: s.after,
        ip: who.ip,
        userAgent: who.userAgent,
      });
    });
  }

  /** P4, after the commit. On failure the change is saved; pressing again is safe (no-op + revoke). */
  async function signOutEverywhere(userId: string): Promise<void> {
    try {
      await revokeSessions(userId);
    } catch {
      throw new UnavailableError(
        "Saved, but signing them out failed. Press again.",
      );
    }
  }

  return {
    async suspend(input: Target & { reason: string }): Promise<void> {
      const reason = input.reason.trim();
      if (reason.length < 3 || reason.length > 500)
        throw new ValidationError("Reason must be 3–500 characters");
      await change(input, undefined, (u) =>
        u.banned
          ? null
          : {
              set: { banned: true, banReason: reason, banExpires: null },
              action: "user.suspend",
              before: { banned: false },
              after: { banned: true, banReason: reason },
            },
      );
      await signOutEverywhere(input.userId);
    },

    async unsuspend(input: Target): Promise<void> {
      await change(input, undefined, (u) =>
        !u.banned
          ? null
          : {
              set: { banned: false, banReason: null, banExpires: null },
              action: "user.unsuspend",
              before: { banned: true },
              after: { banned: false },
            },
      );
    },

    async setRole(input: Target & { role: Role }): Promise<void> {
      await change(input, input.role, (u) =>
        (u.role ?? "USER") === input.role
          ? null
          : {
              set: { role: input.role },
              action: "user.role",
              before: { role: u.role ?? "USER" },
              after: { role: input.role },
            },
      );
      await signOutEverywhere(input.userId);
    },
  };
}
