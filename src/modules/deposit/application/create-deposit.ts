import { UnavailableError } from "@/core/errors";
import { paise, rp } from "@/core/money";
import { type RateLimiter, throttle } from "@/core/rate-limiter";
import { istDayStart } from "@/core/time";
import type { UnitOfWork } from "@/core/unit-of-work";
import { expiresAtFor } from "../domain/expiry";
import { checkAmount, checkDaily } from "../domain/limits";
import { priceForRp, rpForPaise } from "../domain/pricing";
import { pickUpiAccount } from "../domain/upi";
import type { Clock, ConfigPort, Deposit, DepositRepo } from "./ports";

type Deps = {
  uow: UnitOfWork;
  repo: DepositRepo;
  config: ConfigPort;
  limiter: RateLimiter;
  now: Clock;
};

/** The client sends only how much it wants (rule D1); every number is recomputed here from the DB. */
type CreateDepositInput = {
  userId: string;
  amount: { rp: bigint } | { inrPaise: bigint };
};

export function makeCreateDeposit({ uow, repo, config, limiter, now }: Deps) {
  return async ({ userId, amount }: CreateDepositInput): Promise<Deposit> => {
    await throttle(limiter, `deposit:create:${userId}`, 10, 60 * 60);

    return uow.run(async (tx) => {
      // Admin spec P7: refuses new orders only; open ones finish normally.
      if (await config.isBuyingPaused(tx))
        throw new UnavailableError(
          "Buying is paused right now. Please try again later.",
        );
      const at = now();
      // Frees the open-order slot (D4) if the user's previous order ran out of time.
      await repo.expireStaleOpen(tx, userId, at);

      const { buy } = await config.getCurrentRate(tx);
      const rpAmount =
        "rp" in amount
          ? rp(amount.rp)
          : rpForPaise(paise(amount.inrPaise), buy);
      const price = priceForRp(rpAmount, buy);
      checkAmount(price);

      const since = istDayStart(at);
      checkDaily(await repo.sumToday(tx, userId, since), price);

      const upi = pickUpiAccount(
        await config.listActiveUpiAccounts(tx),
        await repo.upiUsageSince(tx, since),
        price,
      );

      // Rate, price and UPI ID are snapshotted here and never change (D2).
      return repo.insert(tx, {
        userId,
        rpAmount,
        inrPaise: price,
        rate: buy,
        upiAccountId: upi.id,
        createdAt: at,
        expiresAt: expiresAtFor(at),
      });
    });
  };
}
