import { rp } from "@/core/money";
import type { UnitOfWork } from "@/core/unit-of-work";
import type { Clock, WalletPort, Withdrawal, WithdrawalRepo } from "./ports";
import { whyNot } from "./shared";

type Deps = {
  uow: UnitOfWork;
  repo: WithdrawalRepo;
  wallet: Pick<WalletPort, "unlock">;
  now: Clock;
};

/** W8: the owner, only while PENDING. The locked RP goes back to available in the same transaction. */
export function makeCancelWithdrawal({ uow, repo, wallet, now }: Deps) {
  return async ({
    userId,
    withdrawalId,
  }: {
    userId: string;
    withdrawalId: string;
  }): Promise<Withdrawal> =>
    uow.run(async (tx) => {
      const w = await repo.transition(tx, {
        id: withdrawalId,
        from: ["PENDING"],
        to: "CANCELLED",
        userId,
        set: { closedAt: now() },
      });
      if (!w) throw await whyNot(repo, tx, withdrawalId, { userId });
      await wallet.unlock(tx, {
        userId,
        amount: rp(w.rpAmount),
        withdrawalId: w.id,
      });
      return w;
    });
}
