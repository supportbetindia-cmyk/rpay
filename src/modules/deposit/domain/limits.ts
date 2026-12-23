import { ValidationError } from "@/core/errors";
import { formatInr, type Paise } from "@/core/money";

export const MIN_DEPOSIT_PAISE = 10_000n; // ₹100      (Q2)
export const MAX_DEPOSIT_PAISE = 5_000_000n; // ₹50,000 (Q2)
const DAILY_DEPOSIT_PAISE = 5_000_000n; // ₹50,000 per user per IST day (Q8)

export function checkAmount(amount: Paise): void {
  if (amount < MIN_DEPOSIT_PAISE)
    throw new ValidationError(`The minimum is ${formatInr(MIN_DEPOSIT_PAISE)}`);
  if (amount > MAX_DEPOSIT_PAISE)
    throw new ValidationError(
      `The maximum is ${formatInr(MAX_DEPOSIT_PAISE)} per order`,
    );
}

/** `todayPaise` = open + under-review + approved orders since IST midnight. */
export function checkDaily(todayPaise: bigint, amount: Paise): void {
  if (todayPaise + amount <= DAILY_DEPOSIT_PAISE) return;
  const left = DAILY_DEPOSIT_PAISE - todayPaise;
  throw new ValidationError(
    left > 0n
      ? `Daily limit is ${formatInr(DAILY_DEPOSIT_PAISE)}. You can buy ${formatInr(left)} more today.`
      : `You've reached today's ${formatInr(DAILY_DEPOSIT_PAISE)} limit. Try again after midnight.`,
  );
}
