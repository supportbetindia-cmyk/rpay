import { UnavailableError } from "@/core/errors";
import type { Paise } from "@/core/money";

type Account = { id: string; dailyCapPaise: bigint };

/**
 * The active account with the least use today that still has room for `amount`.
 * Ties go to the earlier account in the list (config returns oldest first).
 * ponytail: soft cap. Two orders created at the same instant can both fit and overshoot it
 * by one order; fine for an operational limit, add a row lock if it ever must be exact.
 */
export function pickUpiAccount<A extends Account>(
  accounts: readonly A[],
  usedToday: ReadonlyMap<string, bigint>,
  amount: Paise,
): A {
  let best: A | undefined;
  let bestUsed = 0n;
  for (const account of accounts) {
    const used = usedToday.get(account.id) ?? 0n;
    if (used + amount > account.dailyCapPaise) continue;
    if (!best || used < bestUsed) {
      best = account;
      bestUsed = used;
    }
  }
  if (!best) throw new UnavailableError("Buying is unavailable right now");
  return best;
}
