import type { Activity } from "@/components/activity-list";
import { isExpired, listUserDeposits } from "@/modules/deposit";
import { listUserWithdrawals } from "@/modules/withdrawal";

/**
 * The user's latest buys and sells merged, newest first.
 * ponytail: takes the newest `take` of each and merges in memory; add a cursor when someone has
 * more history than one page is worth showing.
 */
export async function recentActivity(
  userId: string,
  take: number,
  only?: "buy" | "sell",
): Promise<Activity[]> {
  const [deposits, withdrawals] = await Promise.all([
    only === "sell" ? [] : listUserDeposits(userId, take),
    only === "buy" ? [] : listUserWithdrawals(userId, take),
  ]);
  const now = new Date();
  return [
    ...deposits.map((d) => ({
      key: d.id,
      kind: "buy" as const,
      href: `/buy/${d.id}`,
      rp: d.rpAmount,
      paise: d.inrPaise,
      // An open order past its expiry reads as expired, as everywhere else.
      status:
        d.status === "AWAITING_PAYMENT" && isExpired(d.expiresAt, now)
          ? "EXPIRED"
          : d.status,
      at: d.createdAt,
    })),
    ...withdrawals.map((w) => ({
      key: w.id,
      kind: "sell" as const,
      href: `/sell/${w.id}`,
      rp: w.rpAmount,
      paise: w.inrPaise,
      status: w.status,
      at: w.createdAt,
    })),
  ]
    .sort((a, b) => b.at.getTime() - a.at.getTime())
    .slice(0, take);
}
