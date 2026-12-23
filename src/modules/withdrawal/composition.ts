// Wires the sell use cases to their real dependencies. Kept apart from index.ts because
// presentation/actions.ts needs these and index.ts re-exports the components (no import cycle).
import type { Tx } from "@/core/unit-of-work";
import { record } from "@/modules/audit";
import { getCurrentRate, isPaused } from "@/modules/config";
import { notify } from "@/modules/notification";
import { getUsable } from "@/modules/payout-method";
import { debit, lock, unlock } from "@/modules/wallet";
import { db, uow } from "@/lib/db";
import { redis } from "@/lib/redis";
import { RedisRateLimiter } from "@/lib/redis-rate-limiter";
import { makeCancelWithdrawal } from "./application/cancel-withdrawal";
import { makeCreateWithdrawal } from "./application/create-withdrawal";
import { makeWithdrawalReview } from "./application/review";
import { makeWithdrawalQueries } from "./infrastructure/prisma-withdrawal-queries";
import { makePrismaWithdrawalRepo } from "./infrastructure/prisma-withdrawal-repo";

const deps = {
  uow,
  repo: makePrismaWithdrawalRepo(),
  config: {
    getCurrentRate,
    isSellingPaused: (tx: Tx) => isPaused("sell", tx),
  },
  payout: { getUsable },
  wallet: { lock, unlock, debit },
  audit: record,
  notify,
  limiter: new RedisRateLimiter(redis),
  now: () => new Date(),
};

export const createWithdrawal = makeCreateWithdrawal(deps);
export const cancelWithdrawal = makeCancelWithdrawal(deps);
export const review = makeWithdrawalReview(deps);

export const queries = makeWithdrawalQueries(db);
