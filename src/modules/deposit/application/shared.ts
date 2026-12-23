import {
  type AppError,
  ForbiddenError,
  InvalidTransitionError,
  NotFoundError,
  ValidationError,
} from "@/core/errors";
import type { Tx } from "@/core/unit-of-work";
import { isExpired } from "../domain/expiry";
import type { DepositRepo, DepositStatus } from "./ports";

const ALREADY: Record<DepositStatus, string> = {
  AWAITING_PAYMENT: "This order is still waiting for payment",
  UNDER_REVIEW: "This order is already being reviewed",
  APPROVED: "This order was already reviewed",
  REJECTED: "This order was already reviewed",
  EXPIRED: "This order expired. Start a new one.",
  CANCELLED: "This order was cancelled",
};

/**
 * A conditional transition matched 0 rows: work out why. Someone else's order reads as
 * not found (never reveal it exists). An open order past its expiry is marked EXPIRED
 * here; the caller returns (not throws) the error so that change commits.
 */
export async function whyNot(
  repo: DepositRepo,
  tx: Tx,
  id: string,
  opts: { userId?: string; actorId?: string; now?: Date } = {},
): Promise<AppError> {
  const d = await repo.find(tx, id);
  if (!d || (opts.userId !== undefined && d.userId !== opts.userId)) {
    return new NotFoundError("Order not found");
  }
  if (opts.actorId !== undefined && d.userId === opts.actorId) {
    return new ForbiddenError(
      "You can't review your own deposit. Ask another admin.",
    );
  }
  if (
    opts.now &&
    d.status === "AWAITING_PAYMENT" &&
    isExpired(d.expiresAt, opts.now)
  ) {
    await repo.transition(tx, { id, from: "AWAITING_PAYMENT", to: "EXPIRED" });
    return new ValidationError(ALREADY.EXPIRED);
  }
  return new InvalidTransitionError(ALREADY[d.status]);
}
