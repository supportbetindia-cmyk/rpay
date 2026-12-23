import { z } from "zod";

// Shapes the browser may send. The holder name is never one of them (decision 2).
export const addPayoutMethodSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("BANK"),
    accountNumber: z.string().trim().min(1, "Enter the account number").max(40),
    ifsc: z.string().trim().min(1, "Enter the IFSC").max(20),
  }),
  z.object({
    type: z.literal("UPI"),
    upiId: z.string().trim().min(1, "Enter a UPI ID").max(320),
  }),
]);

export const payoutMethodIdSchema = z.object({ id: z.string().min(1).max(64) });
