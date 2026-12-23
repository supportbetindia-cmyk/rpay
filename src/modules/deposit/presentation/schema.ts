import { z } from "zod";

// Shapes the browser may send. Every number is recomputed on the server (rule D1);
// amounts arrive as text so no float ever touches money.
export const createDepositSchema = z.object({
  unit: z.enum(["RP", "INR"]),
  amount: z
    .string()
    .trim()
    .min(1, "Enter an amount")
    .max(15, "That amount is too large"),
});

const id = z.string().min(1).max(64);

export const submitUtrSchema = z.object({
  depositId: id,
  utr: z.string().max(40),
  appTxnId: z.string().max(64).optional(),
});

export const depositIdSchema = z.object({ depositId: id });

export const rejectDepositSchema = z.object({
  depositId: id,
  reason: z
    .string()
    .trim()
    .min(3, "Give a reason (at least 3 characters)")
    .max(500, "Keep the reason under 500 characters"),
});
