import { ValidationError } from "@/core/errors";
import { formatInr } from "@/core/money";
import { type RateLimiter, throttle } from "@/core/rate-limiter";
import type { UnitOfWork } from "@/core/unit-of-work";
import type { ReviewInput } from "./approve-deposit";
import type { Clock, Deposit, DepositRepo, Notify, RecordAudit } from "./ports";
import { whyNot } from "./shared";

type Deps = {
  uow: UnitOfWork;
  repo: DepositRepo;
  audit: RecordAudit;
  notify: Notify;
  limiter: RateLimiter;
  now: Clock;
};

/** No money moves. The UTR stays on the order, so it can never be used again (D5, Q5). */
export function makeRejectDeposit({
  uow,
  repo,
  audit,
  notify,
  limiter,
  now,
}: Deps) {
  return async ({
    actorId,
    depositId,
    reason,
    ip,
    userAgent,
  }: ReviewInput & { reason: string }): Promise<Deposit> => {
    const rejectReason = reason.trim();
    if (rejectReason.length < 3 || rejectReason.length > 500) {
      throw new ValidationError("Give a reason between 3 and 500 characters");
    }
    await throttle(limiter, `deposit:review:${actorId}`, 60, 60);

    return uow.run(async (tx) => {
      const d = await repo.transition(tx, {
        id: depositId,
        from: "UNDER_REVIEW",
        notOwnedBy: actorId,
        to: "REJECTED",
        set: { reviewedById: actorId, reviewedAt: now(), rejectReason },
      });
      if (!d) throw await whyNot(repo, tx, depositId, { actorId });

      await audit(tx, {
        actorId,
        action: "deposit.reject",
        entityType: "deposit",
        entityId: d.id,
        before: { status: "UNDER_REVIEW" },
        after: { status: "REJECTED", rejectReason, utr: d.utr },
        ip,
        userAgent,
      });
      await notify(tx, {
        userId: d.userId,
        title: "Payment not confirmed",
        body: `Your ${formatInr(d.inrPaise)} order ${d.reference} was rejected: ${rejectReason}`,
        href: `/buy/${d.id}`,
      });
      return d;
    });
  };
}
