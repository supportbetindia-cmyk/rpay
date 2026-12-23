import { z } from "zod";

// Shapes the browser may send. The payout amount and rate are recomputed on the server (W1).
const id = z.string().min(1).max(64);

export const createWithdrawalSchema = z.object({
  rp: z
    .string()
    .trim()
    .regex(/^\d{1,12}$/, "Enter a whole number of RP"),
  payoutMethodId: id,
});

export const withdrawalIdSchema = z.object({ withdrawalId: id });

export const markPaidSchema = z.object({
  withdrawalId: id,
  payoutRef: z.string().trim().min(1, "Enter the payout reference").max(60),
});

export const rejectWithdrawalSchema = z.object({
  withdrawalId: id,
  reason: z
    .string()
    .trim()
    .min(3, "Give a reason (at least 3 characters)")
    .max(500, "Keep the reason under 500 characters"),
});
