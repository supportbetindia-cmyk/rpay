import { UnavailableError } from "@/core/errors";
import { rp } from "@/core/money";
import { type RateLimiter, throttle } from "@/core/rate-limiter";
import { istDayStart } from "@/core/time";
import type { UnitOfWork } from "@/core/unit-of-work";
import { checkAmount, checkDaily } from "../domain/limits";
import { payoutFor } from "../domain/pricing";
import type {
  Clock,
  ConfigPort,
  PayoutPort,
  WalletPort,
  Withdrawal,
  WithdrawalRepo,
} from "./ports";

type Deps = {
  uow: UnitOfWork;
  repo: WithdrawalRepo;
  config: ConfigPort;
  payout: PayoutPort;
  wallet: Pick<WalletPort, "lock">;
  limiter: RateLimiter;
  now: Clock;
};

/**
 * W1: the client sends only how much RP and where to; the INR is computed here from the DB rate.
 * W6: insert + lock in ONE transaction. The insert comes first because the lock's ledger entry
 * points at the new sell; if the lock fails (not enough available RP) the insert rolls back too.
 */
export function makeCreateWithdrawal({
  uow,
  repo,
  config,
  payout,
  wallet,
  limiter,
  now,
}: Deps) {
  return async (input: {
    userId: string;
    rp: bigint;
    payoutMethodId: string;
  }): Promise<Withdrawal> => {
    const amount = rp(input.rp);
    await throttle(limiter, `withdrawal:create:${input.userId}`, 10, 60 * 60); // W15

    return uow.run(async (tx) => {
      // Admin spec P7: refuses new sells only; open ones finish normally.
      if (await config.isSellingPaused(tx))
        throw new UnavailableError(
          "Selling is paused right now. Please try again later.",
        );
      const at = now();
      const { sell } = await config.getCurrentRate(tx);
      const price = payoutFor(amount, sell);
      checkAmount(amount, price);
      checkDaily(await repo.sumToday(tx, input.userId, istDayStart(at)), price);
      const snapshot = await payout.getUsable(
        tx,
        input.userId,
        input.payoutMethodId,
        at,
      );

      // Rate and payout details are snapshotted here and never change (W2).
      const w = await repo.insert(tx, {
        userId: input.userId,
        rpAmount: amount,
        inrPaise: price,
        rate: sell,
        payoutMethodId: input.payoutMethodId,
        payoutSnapshot: snapshot,
        createdAt: at,
      });
      await wallet.lock(tx, {
        userId: input.userId,
        amount,
        withdrawalId: w.id,
      }); // W5: only available RP; locked RP can't be sold twice
      return w;
    });
  };
}
