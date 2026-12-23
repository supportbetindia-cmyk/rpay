"use server";

import { runAction } from "@/lib/action";
import { requestMeta } from "@/lib/request-meta";
import {
  hasRole,
  isRole,
  requireRecentRole,
  requireRole,
  requireUser,
} from "@/modules/auth";
import { cancelWithdrawal, createWithdrawal, review } from "../composition";
import {
  createWithdrawalSchema,
  markPaidSchema,
  rejectWithdrawalSchema,
  withdrawalIdSchema,
} from "./schema";

export const createWithdrawalAction = runAction(
  createWithdrawalSchema,
  async ({ rp, payoutMethodId }) => {
    const user = await requireUser();
    const w = await createWithdrawal({
      userId: user.id,
      rp: BigInt(rp),
      payoutMethodId,
    });
    return { id: w.id };
  },
);

export const cancelWithdrawalAction = runAction(
  withdrawalIdSchema,
  async ({ withdrawalId }) => {
    const user = await requireUser();
    const w = await cancelWithdrawal({ userId: user.id, withdrawalId });
    return { status: w.status };
  },
);

// recent: the step moves money, so it needs a recent sign-in (admin spec P9).
async function admin({ recent = false } = {}) {
  const a = await (recent ? requireRecentRole : requireRole)("FINANCE");
  return { actorId: a.id, ...(await requestMeta()) };
}

export const claimWithdrawalAction = runAction(
  withdrawalIdSchema,
  async ({ withdrawalId }) => {
    const w = await review.claim({ ...(await admin()), withdrawalId });
    return { status: w.status };
  },
);

export const approveWithdrawalAction = runAction(
  withdrawalIdSchema,
  async ({ withdrawalId }) => {
    const w = await review.approve({
      ...(await admin({ recent: true })),
      withdrawalId,
    });
    return { status: w.status };
  },
);

export const markPaidAction = runAction(markPaidSchema, async (input) => {
  const w = await review.markPaid({
    ...(await admin({ recent: true })),
    ...input,
  });
  return { status: w.status };
});

export const rejectWithdrawalAction = runAction(
  rejectWithdrawalSchema,
  async (input) => {
    const w = await review.reject({ ...(await admin()), ...input });
    return { status: w.status };
  },
);

// Hand back to the queue: no recent sign-in (moves no money, admin spec decision 1).
// Any ADMIN+ may hand back someone else's pick-up (decision 3); FINANCE only their own.
export const releaseWithdrawalAction = runAction(
  withdrawalIdSchema,
  async ({ withdrawalId }) => {
    const a = await requireRole("FINANCE");
    const role = a.role ?? "USER";
    const w = await review.release({
      actorId: a.id,
      ...(await requestMeta()),
      withdrawalId,
      override: isRole(role) && hasRole(role, "ADMIN"),
    });
    return { status: w.status };
  },
);
