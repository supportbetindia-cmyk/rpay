import { ValidationError } from "@/core/errors";
import { formatInr, formatRp, type Paise, type Rp } from "@/core/money";

export const MIN_SELL_RP = 100n; //                (Q2)
export const MAX_SELL_PAISE = 2_500_000n; // ₹25,000 per sell (Q8)
const DAILY_SELL_PAISE = 2_500_000n; //       ₹25,000 per user per IST day (Q8)
/** Sells at or above this need a second admin before they can be marked paid (W10, decision 3). */
export const SECOND_ADMIN_FROM_PAISE = 1_000_000n; // ₹10,000

export function checkAmount(rp: Rp, amount: Paise): void {
  if (rp < MIN_SELL_RP)
    throw new ValidationError(`The minimum is ${formatRp(MIN_SELL_RP)}`);
  if (amount > MAX_SELL_PAISE)
    throw new ValidationError(
      `The maximum is ${formatInr(MAX_SELL_PAISE)} per sell`,
    );
}

/** `todayPaise` = pending, processing and paid sells since IST midnight. */
export function checkDaily(todayPaise: bigint, amount: Paise): void {
  if (todayPaise + amount <= DAILY_SELL_PAISE) return;
  const left = DAILY_SELL_PAISE - todayPaise;
  throw new ValidationError(
    left > 0n
      ? `Daily limit is ${formatInr(DAILY_SELL_PAISE)}. You can sell ${formatInr(left)} more today.`
      : `You've reached today's ${formatInr(DAILY_SELL_PAISE)} limit. Try again after midnight.`,
  );
}

export function needsSecondAdmin(amount: bigint): boolean {
  return amount >= SECOND_ADMIN_FROM_PAISE;
}
