import { ValidationError } from "@/core/errors";

/**
 * "4021 8836 1170" or "4021-8836-1170" → "402188361170". Rule D5: a UTR is exactly
 * 12 digits once spaces and hyphens are removed; it's stored in this form so the
 * unique index catches the same UTR typed two different ways.
 */
export function normalizeUtr(input: string): string {
  const utr = input.replace(/[\s-]/g, "");
  if (!/^\d{12}$/.test(utr))
    throw new ValidationError(
      "Enter the 12-digit UTR from your payment receipt",
    );
  return utr;
}
