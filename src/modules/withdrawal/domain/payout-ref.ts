import { ValidationError } from "@/core/errors";

/** The bank's reference for the manual payout: 12-digit IMPS/UPI or 16–22 character NEFT UTR (W11). */
export function normalizePayoutRef(input: string): string {
  const ref = input.replace(/\s+/g, "").toUpperCase();
  if (!/^[A-Z0-9]{6,35}$/.test(ref))
    throw new ValidationError(
      "Enter the bank's reference: 6 to 35 letters or digits",
    );
  return ref;
}
