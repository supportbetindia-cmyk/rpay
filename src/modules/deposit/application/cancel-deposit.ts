import type { UnitOfWork } from "@/core/unit-of-work";
import type { Deposit, DepositRepo } from "./ports";
import { whyNot } from "./shared";

type Deps = { uow: UnitOfWork; repo: DepositRepo };

/** The user closes an order they haven't paid. No money is involved, so expiry doesn't matter here. */
export function makeCancelDeposit({ uow, repo }: Deps) {
  return async (input: {
    userId: string;
    depositId: string;
  }): Promise<Deposit> =>
    uow.run(async (tx) => {
      const updated = await repo.transition(tx, {
        id: input.depositId,
        from: "AWAITING_PAYMENT",
        to: "CANCELLED",
        userId: input.userId,
      });
      if (!updated)
        throw await whyNot(repo, tx, input.depositId, { userId: input.userId });
      return updated;
    });
}
