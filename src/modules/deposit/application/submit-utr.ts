import { AppError } from "@/core/errors";
import { type RateLimiter, throttle } from "@/core/rate-limiter";
import type { UnitOfWork } from "@/core/unit-of-work";
import { normalizeUtr } from "../domain/utr";
import type { Clock, Deposit, DepositRepo } from "./ports";
import { whyNot } from "./shared";

type Deps = {
  uow: UnitOfWork;
  repo: DepositRepo;
  limiter: RateLimiter;
  now: Clock;
};

type SubmitUtrInput = {
  userId: string;
  depositId: string;
  utr: string;
  appTxnId?: string | undefined;
};

export function makeSubmitUtr({ uow, repo, limiter, now }: Deps) {
  return async (input: SubmitUtrInput): Promise<Deposit> => {
    // Limits UTR guessing as well as typos.
    await throttle(limiter, `deposit:utr:${input.userId}`, 5, 15 * 60);
    const utr = normalizeUtr(input.utr);

    // Errors are returned from the transaction, not thrown, so an expiry marked by whyNot() commits.
    const outcome = await uow.run(async (tx) => {
      const at = now();
      const updated = await repo.transition(tx, {
        id: input.depositId,
        from: "AWAITING_PAYMENT",
        to: "UNDER_REVIEW",
        userId: input.userId, // D6: only the owner…
        notExpiredAt: at, //     …and only before expiry
        set: { utr, appTxnId: input.appTxnId?.trim() || null, submittedAt: at },
      });
      return (
        updated ??
        (await whyNot(repo, tx, input.depositId, {
          userId: input.userId,
          now: at,
        }))
      );
    });
    if (outcome instanceof AppError) throw outcome;
    return outcome;
  };
}
