// Wires the deposit use cases to their real dependencies. Kept apart from index.ts because
// presentation/actions.ts needs these and index.ts re-exports the actions (no import cycle).
import type { Tx } from "@/core/unit-of-work";
import {
  getCurrentRate,
  isPaused,
  listActiveUpiAccounts,
} from "@/modules/config";
import { record } from "@/modules/audit";
import { notify } from "@/modules/notification";
import { credit } from "@/modules/wallet";
import { db, uow } from "@/lib/db";
import { redis } from "@/lib/redis";
import { RedisRateLimiter } from "@/lib/redis-rate-limiter";
import { makeApproveDeposit } from "./application/approve-deposit";
import { makeCancelDeposit } from "./application/cancel-deposit";
import { makeCreateDeposit } from "./application/create-deposit";
import { makeRejectDeposit } from "./application/reject-deposit";
import { makeSubmitUtr } from "./application/submit-utr";
import { makePrismaDepositRepo } from "./infrastructure/prisma-deposit-repo";
import { makeDepositQueries } from "./infrastructure/prisma-deposit-queries";

const deps = {
  uow,
  repo: makePrismaDepositRepo(),
  config: {
    getCurrentRate,
    listActiveUpiAccounts,
    isBuyingPaused: (tx: Tx) => isPaused("buy", tx),
  },
  wallet: { credit },
  audit: record,
  notify,
  limiter: new RedisRateLimiter(redis),
  now: () => new Date(),
};

export const createDeposit = makeCreateDeposit(deps);
export const submitUtr = makeSubmitUtr(deps);
export const cancelDeposit = makeCancelDeposit(deps);
export const approveDeposit = makeApproveDeposit(deps);
export const rejectDeposit = makeRejectDeposit(deps);

export const queries = makeDepositQueries(db);
