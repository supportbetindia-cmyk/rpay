import { paise, type Paise, type Rate, type Rp } from "@/core/money";

/** floor(rp × rate / 100): the user never receives a fractional paisa (Q3, platform's favour). */
export function payoutFor(amount: Rp, sellRate: Rate): Paise {
  return paise((amount * sellRate) / 100n);
}
