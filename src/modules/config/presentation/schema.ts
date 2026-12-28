import { z } from "zod";

// Shapes the browser may send. The limit arrives as rupee text; parseRupees turns it into
// exact paise on the server, so no float ever touches money.
const id = z.string().min(1).max(64);
const rupees = z
  .string()
  .trim()
  .min(1, "Enter a daily limit")
  .max(15, "That amount is too large");

const payeeName = z
  .string()
  .trim()
  .min(2, "At least 2 characters")
  .max(50, "At most 50 characters");

export const addUpiSchema = z.object({
  upiId: z.string().trim().min(1, "Enter a UPI ID").max(320),
  payeeName,
  dailyCap: rupees,
});

export const upiIdSchema = z.object({ id });

export const setUpiActiveSchema = z.object({ id, active: z.boolean() });

export const setUpiCapSchema = z.object({ id, dailyCap: rupees });

export const renameUpiSchema = z.object({ id, payeeName });

// Rates arrive as text and become exact bigints on the server (rateFromDecimal), never floats.
const rateText = z
  .string()
  .trim()
  .min(1, "Enter a rate")
  .max(15, "That rate is too large")
  .regex(
    /^\d+(\.\d{1,4})?$/,
    "Use a number with up to 4 decimals, like 1.0500",
  );

export const setRateSchema = z.object({
  buyRate: rateText,
  sellRate: rateText,
});

export const setPauseSchema = z.object({
  side: z.enum(["buy", "sell"]),
  paused: z.boolean(),
});
