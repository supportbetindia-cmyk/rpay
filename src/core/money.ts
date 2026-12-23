import { ValidationError } from "./errors";

/**
 * Whole RP units. A branded bigint: plain bigints (or paise, later) can't be passed
 * where RP is expected without going through rp().
 */
export type Rp = bigint & { readonly __brand: "Rp" };

/** The only way to make an Rp. Amounts that move money must be positive. */
export function rp(value: bigint): Rp {
  if (value <= 0n)
    throw new ValidationError("RP amount must be a positive whole number");
  return value as Rp;
}

/** Whole paise (₹1 = 100). Branded like Rp so the two can never be mixed up. */
export type Paise = bigint & { readonly __brand: "Paise" };

/** The only way to make Paise. Amounts that move money must be positive. */
export function paise(value: bigint): Paise {
  if (value <= 0n)
    throw new ValidationError("INR amount must be a positive number of paise");
  return value as Paise;
}

/**
 * INR per RP, scaled by 10,000: a Decimal(12,4) as an integer, so ₹1.0500 = 10500n.
 * Rates never become a JS number.
 */
export type Rate = bigint & { readonly __brand: "Rate" };

export function rate(value: bigint): Rate {
  if (value <= 0n) throw new ValidationError("Rate must be positive");
  return value as Rate;
}

/** "1.05" or "1.0500" (a Decimal(12,4) as text, e.g. Prisma's Decimal.toFixed(4)) → 10500n. No floats. */
export function rateFromDecimal(text: string): Rate {
  const match = /^(\d+)(?:\.(\d{1,4}))?$/.exec(text);
  if (!match) throw new ValidationError(`Invalid rate "${text}"`);
  return rate(BigInt(`${match[1]}${(match[2] ?? "").padEnd(4, "0")}`));
}

/** 10500n → "1.0500", for writing the snapshot back to a Decimal(12,4) column. */
export function rateToDecimal(value: Rate): string {
  const digits = value.toString().padStart(5, "0");
  return `${digits.slice(0, -4)}.${digits.slice(-4)}`;
}

const inrGrouping = new Intl.NumberFormat("en-IN");

/** 123450n → "₹1,234.50". Indian digit grouping; exact for any size (Intl formats bigint directly). */
export function formatInr(amountPaise: bigint): string {
  const rupees = amountPaise / 100n;
  const rest = (amountPaise % 100n).toString().padStart(2, "0");
  return `₹${inrGrouping.format(rupees)}.${rest}`;
}

/** 1500n → "1,500 RP" (Indian grouping, exact). */
export function formatRp(amount: bigint): string {
  return `${inrGrouping.format(amount)} RP`;
}

/** "500", "500.5", "500.50" → 50050n. Rupee text typed by a user; up to 2 decimals, no floats. */
export function parseRupees(text: string): Paise {
  const match = /^(\d{1,12})(?:\.(\d{1,2}))?$/.exec(text.trim());
  if (!match) throw new ValidationError("Enter an amount in rupees, like 500 or 500.50");
  return paise(BigInt(match[1]!) * 100n + BigInt((match[2] ?? "").padEnd(2, "0")));
}
