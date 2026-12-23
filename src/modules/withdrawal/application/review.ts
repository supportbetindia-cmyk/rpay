import { ValidationError } from "@/core/errors";
import { formatInr, formatRp, rp } from "@/core/money";
import { type RateLimiter, throttle } from "@/core/rate-limiter";
import type { UnitOfWork } from "@/core/unit-of-work";
import { needsSecondAdmin, SECOND_ADMIN_FROM_PAISE } from "../domain/limits";
import { normalizePayoutRef } from "../domain/payout-ref";
import type {
  AdminInput,
  Clock,
  Notify,
  RecordAudit,
  WalletPort,
  Withdrawal,
  WithdrawalRepo,
} from "./ports";
import { whyNot } from "./shared";

type Deps = {
  uow: UnitOfWork;
  repo: WithdrawalRepo;
  wallet: Pick<WalletPort, "unlock" | "debit">;
  audit: RecordAudit;
  notify: Notify;
  limiter: RateLimiter;
  now: Clock;
};

/**
 * The admin side of a sell: claim → (second-admin approve) → mark paid, or reject; or release
 * (hand back to the queue).
 * Each is ONE transaction: conditional status change + wallet move + audit + notification (W6).
 * Callers (server actions) have already checked requireRole("FINANCE").
 */
export function makeWithdrawalReview({
  uow,
  repo,
  wallet,
  audit,
  notify,
  limiter,
  now,
}: Deps) {
  const guard = (actorId: string) =>
    throttle(limiter, `withdrawal:review:${actorId}`, 60, 60); // W15

  const log = (
    tx: Parameters<RecordAudit>[0],
    i: AdminInput,
    action: string,
    before: Record<string, unknown>,
    after: Record<string, unknown>,
  ) =>
    audit(tx, {
      actorId: i.actorId,
      action,
      entityType: "withdrawal",
      entityId: i.withdrawalId,
      before,
      after,
      ip: i.ip,
      userAgent: i.userAgent,
    });

  return {
    /** PENDING → PROCESSING. From now on the user can't cancel and only this admin can finish it. */
    async claim(i: AdminInput): Promise<Withdrawal> {
      await guard(i.actorId);
      return uow.run(async (tx) => {
        const at = now();
        const w = await repo.transition(tx, {
          id: i.withdrawalId,
          from: ["PENDING"],
          to: "PROCESSING",
          notOwnedBy: i.actorId,
          set: { claimedById: i.actorId, claimedAt: at },
        });
        if (!w)
          throw await whyNot(repo, tx, i.withdrawalId, { actorId: i.actorId });
        await log(
          tx,
          i,
          "withdrawal.claim",
          { status: "PENDING" },
          { status: "PROCESSING" },
        );
        await notify(tx, {
          userId: w.userId,
          title: "Sell being processed",
          body: `We're sending ${formatInr(w.inrPaise)} for sell ${w.reference}.`,
          href: `/sell/${w.id}`,
        });
        return w;
      });
    },

    /** W10: a second FINANCE admin signs off a large payout before the claimer marks it paid. */
    async approve(i: AdminInput): Promise<Withdrawal> {
      await guard(i.actorId);
      return uow.run(async (tx) => {
        const w = await repo.approve(tx, {
          id: i.withdrawalId,
          actorId: i.actorId,
          at: now(),
          minPaise: SECOND_ADMIN_FROM_PAISE,
        });
        if (!w) throw await whyNotApproved(repo, tx, i);
        await log(
          tx,
          i,
          "withdrawal.approve",
          { approvedById: null },
          { approvedById: i.actorId, inrPaise: w.inrPaise },
        );
        return w;
      });
    },

    /** PROCESSING → PAID + debit of the locked RP. Only the claimer; large sells need approval first. */
    async markPaid(i: AdminInput & { payoutRef: string }): Promise<Withdrawal> {
      const payoutRef = normalizePayoutRef(i.payoutRef);
      await guard(i.actorId);
      return uow.run(async (tx) => {
        const at = now();
        const w = await repo.transition(tx, {
          id: i.withdrawalId,
          from: ["PROCESSING"],
          to: "PAID",
          claimedBy: i.actorId,
          approvedIfAtLeast: SECOND_ADMIN_FROM_PAISE,
          set: { payoutRef, paidAt: at, closedAt: at },
        });
        if (!w)
          throw await whyNot(repo, tx, i.withdrawalId, { actorId: i.actorId });
        // The amount comes from the sell row, never from the request (N-6).
        await wallet.debit(tx, {
          userId: w.userId,
          amount: rp(w.rpAmount),
          withdrawalId: w.id,
          actorId: i.actorId,
        });
        await log(
          tx,
          i,
          "withdrawal.paid",
          { status: "PROCESSING" },
          {
            status: "PAID",
            payoutRef,
            rpAmount: w.rpAmount,
            inrPaise: w.inrPaise,
          },
        );
        await notify(tx, {
          userId: w.userId,
          title: "Payout sent",
          body: `${formatInr(w.inrPaise)} sent for sell ${w.reference} (bank reference ${payoutRef}).`,
          href: `/sell/${w.id}`,
        });
        return w;
      });
    },

    /**
     * PROCESSING → PENDING: back in the queue, RP stays locked (admin spec P10). The claimer, or an
     * ADMIN+ (`override`) for a claimer who went quiet. Clears the second-admin approval too, so
     * the next claimer gets a fresh maker-checker. No wallet move, no seller notification.
     */
    async release(i: AdminInput & { override: boolean }): Promise<Withdrawal> {
      await guard(i.actorId);
      return uow.run(async (tx) => {
        const before = await repo.find(tx, i.withdrawalId);
        const w =
          before &&
          (await repo.transition(tx, {
            id: i.withdrawalId,
            from: ["PROCESSING"],
            to: "PENDING",
            notOwnedBy: i.actorId,
            // Not overriding: only your own pick-up. Overriding: only the claimer just read, so
            // a sell that changed hands in between isn't released by mistake.
            claimedBy: i.override
              ? (before.claimedById ?? i.actorId)
              : i.actorId,
            set: {
              claimedById: null,
              claimedAt: null,
              approvedById: null,
              approvedAt: null,
            },
          }));
        if (!w)
          throw await whyNot(repo, tx, i.withdrawalId, {
            actorId: i.actorId,
            override: i.override,
          });
        await log(
          tx,
          i,
          "withdrawal.release",
          {
            status: "PROCESSING",
            claimedById: before?.claimedById ?? null,
            approvedById: before?.approvedById ?? null,
          },
          { status: "PENDING" },
        );
        return w;
      });
    },

    /** PENDING (any admin but the owner) or PROCESSING (only the claimer) → REJECTED + unlock. */
    async reject(i: AdminInput & { reason: string }): Promise<Withdrawal> {
      const rejectReason = i.reason.trim();
      if (rejectReason.length < 3 || rejectReason.length > 500)
        throw new ValidationError("Give a reason between 3 and 500 characters");
      await guard(i.actorId);
      return uow.run(async (tx) => {
        const w = await repo.transition(tx, {
          id: i.withdrawalId,
          from: ["PENDING", "PROCESSING"],
          to: "REJECTED",
          notOwnedBy: i.actorId,
          claimedBy: i.actorId,
          set: { rejectedById: i.actorId, rejectReason, closedAt: now() },
        });
        if (!w)
          throw await whyNot(repo, tx, i.withdrawalId, { actorId: i.actorId });
        await wallet.unlock(tx, {
          userId: w.userId,
          amount: rp(w.rpAmount),
          withdrawalId: w.id,
          actorId: i.actorId,
        });
        await log(
          tx,
          i,
          "withdrawal.reject",
          {},
          { status: "REJECTED", rejectReason },
        );
        await notify(tx, {
          userId: w.userId,
          title: "Sell rejected",
          body: `Sell ${w.reference} was rejected: ${rejectReason}. ${formatRp(w.rpAmount)} is back in your balance.`,
          href: `/sell/${w.id}`,
        });
        return w;
      });
    },
  };
}

async function whyNotApproved(
  repo: WithdrawalRepo,
  tx: Parameters<WithdrawalRepo["find"]>[0],
  i: AdminInput,
) {
  const w = await repo.find(tx, i.withdrawalId);
  if (w && w.status === "PROCESSING") {
    if (!needsSecondAdmin(w.inrPaise))
      return new ValidationError("This sell doesn't need a second admin");
    if (w.approvedById)
      return new ValidationError("A second admin already approved this sell");
    if (w.claimedById === i.actorId)
      return new ValidationError(
        "You picked this sell up, so a different admin must approve it",
      );
  }
  return whyNot(repo, tx, i.withdrawalId, { actorId: i.actorId });
}
