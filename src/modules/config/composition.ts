// Wires the admin UPI actions to their real dependencies. Kept apart from index.ts because
// presentation/actions.ts needs these and index.ts re-exports the components (no import cycle).
import { record } from "@/modules/audit";
import { uow } from "@/lib/db";
import { redis } from "@/lib/redis";
import { RedisRateLimiter } from "@/lib/redis-rate-limiter";
import { makeSettingsAdmin } from "./application/settings-admin";
import { makeUpiAdmin } from "./application/upi-admin";
import { makePrismaSettingsRepo } from "./infrastructure/prisma-settings-repo";
import { makePrismaUpiRepo } from "./infrastructure/prisma-upi-repo";

const limiter = new RedisRateLimiter(redis);

export const upiAdmin = makeUpiAdmin({
  uow,
  repo: makePrismaUpiRepo(),
  audit: record,
  limiter,
});

export const settingsAdmin = makeSettingsAdmin({
  uow,
  repo: makePrismaSettingsRepo(),
  audit: record,
  limiter,
});
