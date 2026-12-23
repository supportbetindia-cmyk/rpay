"use server";

import { ValidationError } from "@/core/errors";
import { parseRupees } from "@/core/money";
import { runAction } from "@/lib/action";
import { requestMeta } from "@/lib/request-meta";
import { requireRecentRole, requireRole, requireUser } from "@/modules/auth";
import {
  approveDeposit,
  cancelDeposit,
  createDeposit,
  rejectDeposit,
  submitUtr,
} from "../composition";
import {
  createDepositSchema,
  depositIdSchema,
  rejectDepositSchema,
  submitUtrSchema,
} from "./schema";

export const createDepositAction = runAction(
  createDepositSchema,
  async ({ unit, amount }) => {
    const user = await requireUser();
    if (unit === "RP" && !/^\d+$/.test(amount)) {
      throw new ValidationError("Enter a whole number of RP");
    }
    const d = await createDeposit({
      userId: user.id,
      amount:
        unit === "RP"
          ? { rp: BigInt(amount) }
          : { inrPaise: parseRupees(amount) },
    });
    return { id: d.id };
  },
);

export const submitUtrAction = runAction(submitUtrSchema, async (input) => {
  const user = await requireUser();
  const d = await submitUtr({ userId: user.id, ...input });
  return { status: d.status };
});

export const cancelDepositAction = runAction(
  depositIdSchema,
  async ({ depositId }) => {
    const user = await requireUser();
    const d = await cancelDeposit({ userId: user.id, depositId });
    return { status: d.status };
  },
);

export const approveDepositAction = runAction(
  depositIdSchema,
  async ({ depositId }) => {
    const admin = await requireRecentRole("FINANCE"); // adds RP: recent sign-in (P9)
    const d = await approveDeposit({
      actorId: admin.id,
      depositId,
      ...(await requestMeta()),
    });
    return { status: d.status };
  },
);

export const rejectDepositAction = runAction(
  rejectDepositSchema,
  async (input) => {
    const admin = await requireRole("FINANCE");
    const d = await rejectDeposit({
      actorId: admin.id,
      ...input,
      ...(await requestMeta()),
    });
    return { status: d.status };
  },
);
