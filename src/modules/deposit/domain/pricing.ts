import { ValidationError } from "@/core/errors";
import { paise, rp, type Paise, type Rate, type Rp } from "@/core/money";

// Rate = INR per RP × 10,000, so the price in paise is rp × rate / 100.

/** What the user pays for `amount` RP. A fractional paisa rounds up, in the platform's favour (Q3). */
export function priceForRp(amount: Rp, buyRate: Rate): Paise {
  return paise((amount * buyRate + 99n) / 100n);
}

/**
 * How many whole RP `budget` paise buys (rounded down). The order is then priced
 * with priceForRp(), which is always ≤ budget, so the stored pair always agrees.
 */
export function rpForPaise(budget: Paise, buyRate: Rate): Rp {
  const amount = (budget * 100n) / buyRate;
  if (amount === 0n)
    throw new ValidationError("That amount is too small to buy any RP");
  return rp(amount);
}
