import { ValidationError } from "./errors";
import type { Paise } from "./money";

// name@handle, as UPI apps expect it. Checked rather than percent-encoded: some apps
// don't decode "%40" in the payee address.
const UPI_ID = /^[a-zA-Z0-9.\-_]{2,256}@[a-zA-Z0-9]{2,64}$/;

export function isUpiId(value: string): boolean {
  return UPI_ID.test(value);
}

/** UPI IDs are case-insensitive; storing them lowercase lets the plain unique index catch duplicates. */
export function normalizeUpiId(value: string): string {
  return value.trim().toLowerCase();
}

/**
 * The link inside a UPI QR code. A buy order prefills amount and reference so the payer can't
 * mistype them; the admin preview QR has neither.
 */
export function upiPayUri(p: {
  upiId: string;
  payeeName: string;
  amount?: Paise;
  reference?: string;
}): string {
  if (!isUpiId(p.upiId))
    throw new ValidationError(`Invalid UPI ID "${p.upiId}"`);
  let uri = `upi://pay?pa=${p.upiId}&pn=${encodeURIComponent(p.payeeName)}`;
  if (p.amount !== undefined)
    uri += `&am=${p.amount / 100n}.${(p.amount % 100n).toString().padStart(2, "0")}`;
  if (p.reference !== undefined)
    uri += `&tn=${encodeURIComponent(p.reference)}`;
  return `${uri}&cu=INR`;
}

/**
 * "Pay with" buttons on the buy screen: the same payment link, opened in a chosen app.
 * The app schemes aren't official; if the app isn't installed the tap does nothing,
 * so "Any UPI app" (the standard upi:// link) stays as the fallback.
 */
export const UPI_APPS = [
  { name: "PhonePe", scheme: "phonepe://pay" },
  { name: "Google Pay", scheme: "tez://upi/pay" },
  { name: "Paytm", scheme: "paytmmp://pay" },
  { name: "Any UPI app", scheme: "upi://pay" },
] as const;

export function upiAppLink(uri: string, scheme: string): string {
  return uri.replace(/^upi:\/\/pay/, scheme);
}
