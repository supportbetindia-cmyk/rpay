// Wires payout methods to their real dependencies. Kept apart from index.ts because
// presentation/actions.ts needs these and index.ts re-exports the components (no import cycle).
import { env } from "@/env";
import { db, uow } from "@/lib/db";
import { makeFieldCrypto } from "@/lib/field-crypto";
import { redis } from "@/lib/redis";
import { RedisRateLimiter } from "@/lib/redis-rate-limiter";
import { makePayoutMethods } from "./application/payout-methods";
import {
  makePayoutQueries,
  makePrismaPayoutMethodRepo,
} from "./infrastructure/prisma-payout-method-repo";

export const fieldCrypto = makeFieldCrypto(env.FIELD_ENCRYPTION_KEY);

export const payoutMethods = makePayoutMethods({
  uow,
  repo: makePrismaPayoutMethodRepo(),
  cipher: fieldCrypto,
  limiter: new RedisRateLimiter(redis),
  now: () => new Date(),
});

export const payoutQueries = makePayoutQueries(db);
