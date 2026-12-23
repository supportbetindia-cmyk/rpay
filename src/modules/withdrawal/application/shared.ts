import {
  type AppError,
  ForbiddenError,
  InvalidTransitionError,
  NotFoundError,
} from "@/core/errors";
import type { Tx } from "@/core/unit-of-work";
import { needsSecondAdmin } from "../domain/limits";
import type { WithdrawalRepo, WithdrawalStatus } from "./ports";

const ALREADY: Record<WithdrawalStatus, string> = {
  PENDING: "This sell hasn't been picked up yet",
  PROCESSING: "An admin is already processing this sell",
  PAID: "This sell was already paid",
  REJECTED: "This sell was already rejected",
  CANCELLED: "This sell was cancelled",
};

/**
 * A conditional change matched 0 rows: work out why. Someone else's sell reads as not found
 * (never reveal it exists). Checks run in the order a user would want to hear them.
 */
export async function whyNot(
  repo: WithdrawalRepo,
  tx: Tx,
  id: string,
  /** override: an ADMIN+ handing back someone else's pick-up (admin spec decision 3). */
  opts: { userId?: string; actorId?: string; override?: boolean } = {},
): Promise<AppError> {
  const w = await repo.find(tx, id);
  if (!w || (opts.userId !== undefined && w.userId !== opts.userId))
    return new NotFoundError("Sell not found");
  if (opts.actorId !== undefined) {
    if (w.userId === opts.actorId)
      return new ForbiddenError(
        "You can't handle your own sell. Ask another admin.",
      );
    if (
      w.status === "PROCESSING" &&
      w.claimedById !== opts.actorId &&
      !opts.override
    )
      return new ForbiddenError(
        "Another admin picked this sell up. Only they can finish it.",
      );
    if (
      w.status === "PROCESSING" &&
      needsSecondAdmin(w.inrPaise) &&
      !w.approvedById
    )
      return new ForbiddenError(
        "A second admin must approve this sell before it's marked paid.",
      );
  }
  return new InvalidTransitionError(ALREADY[w.status]);
}
