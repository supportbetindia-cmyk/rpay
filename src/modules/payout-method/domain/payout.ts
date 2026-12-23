import { ValidationError } from "@/core/errors";

/** Digits only; spaces and hyphens people type from a passbook are dropped. 9–18 digits (Indian banks). */
export function normalizeAccountNumber(input: string): string {
  const digits = input.replace(/[\s-]/g, "");
  if (!/^\d{9,18}$/.test(digits))
    throw new ValidationError("Account number must be 9 to 18 digits");
  return digits;
}

/** 4 letters (bank), a 0, then 6 letters or digits (branch), e.g. HDFC0001234. */
export function normalizeIfsc(input: string): string {
  const ifsc = input.trim().toUpperCase();
  if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc))
    throw new ValidationError("Enter a valid IFSC, like HDFC0001234");
  return ifsc;
}

/** How a bank account is shown everywhere except to the admin paying it out (W14). */
export function maskAccount(last4: string): string {
  return `•••• ${last4}`;
}

export const COOLING_MS = 24 * 60 * 60 * 1000; // W13: a new payout method is usable after 24 h
