// Wires the user-management use cases. Kept apart from index.ts because presentation/actions.ts
// needs these and index.ts re-exports the components (no import cycle).
import { record } from "@/modules/audit";
import { revokeUserSessions } from "@/modules/auth";
import { uow } from "@/lib/db";
import { redis } from "@/lib/redis";
import { RedisRateLimiter } from "@/lib/redis-rate-limiter";
import { makeManageUser } from "./application/manage-user";
import { makePrismaUserRepo } from "./infrastructure/prisma-user-repo";

export const manageUser = makeManageUser({
  uow,
  repo: makePrismaUserRepo(),
  audit: record,
  revokeSessions: revokeUserSessions,
  limiter: new RedisRateLimiter(redis),
});
