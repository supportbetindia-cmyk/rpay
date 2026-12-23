import { formatInr, formatRp, rp } from "@/core/money";
import { type RateLimiter, throttle } from "@/core/rate-limiter";
import type { UnitOfWork } from "@/core/unit-of-work";
import type {
  Clock,
  Deposit,
  DepositRepo,
  Notify,
  RecordAudit,
  RequestMeta,
  WalletPort,
} from "./ports";
import { whyNot } from "./shared";

type Deps = {
  uow: UnitOfWork;
  repo: DepositRepo;
  wallet: WalletPort;
  audit: RecordAudit;
  notify: Notify;
  limiter: RateLimiter;
  now: Clock;
};

export type ReviewInput = { actorId: string; depositId: string } & RequestMeta;

/**
 * Rule D8: status + credit + audit + notification in ONE transaction; any failure undoes all four.
 * D7: only from UNDER_REVIEW, so a second approve (another tab, another admin) changes nothing.
 * D13: an admin can never review their own deposit (checked in the same UPDATE).
 * D9: the wallet's unique ledger key would refuse a second credit even if this check were bypassed.
 * The caller (server action) has already checked requireRole("FINANCE").
 */
export function makeApproveDeposit({
  uow,
  repo,
  wallet,
  audit,
  notify,
  limiter,
  now,
}: Deps) {
  return async ({
    actorId,
    depositId,
    ip,
    userAgent,
  }: ReviewInput): Promise<Deposit> => {
    await throttle(limiter, `deposit:review:${actorId}`, 60, 60);

    return uow.run(async (tx) => {
      const d = await repo.transition(tx, {
        id: depositId,
        from: "UNDER_REVIEW",
        notOwnedBy: actorId,
        to: "APPROVED",
        set: { reviewedById: actorId, reviewedAt: now() },
      });
      if (!d) throw await whyNot(repo, tx, depositId, { actorId });

      // The amount comes from the order row, never from the request (N-6).
      await wallet.credit(tx, {
        userId: d.userId,
        amount: rp(d.rpAmount),
        depositId: d.id,
        actorId,
      });
      await audit(tx, {
        actorId,
        action: "deposit.approve",
        entityType: "deposit",
        entityId: d.id,
        before: { status: "UNDER_REVIEW" },
        after: {
          status: "APPROVED",
          rpAmount: d.rpAmount,
          inrPaise: d.inrPaise,
          utr: d.utr,
        },
        ip,
        userAgent,
      });
      await notify(tx, {
        userId: d.userId,
        title: "RP added",
        body: `${formatRp(d.rpAmount)} credited for your ${formatInr(d.inrPaise)} payment (order ${d.reference}).`,
        href: `/buy/${d.id}`,
      });
      return d;
    });
  };
}
