import Link from "next/link";
import { ArrowDownLeft, ArrowUpRight } from "lucide-react";
import { ActivityList } from "@/components/activity-list";
import { Money, RpAmount } from "@/components/money";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { AppError } from "@/core/errors";
import { rateToDecimal, rp } from "@/core/money";
import { requireUser } from "@/modules/auth";
import { getCurrentRate } from "@/modules/config";
import { listUserWithdrawals, payoutFor } from "@/modules/withdrawal";
import { getBalance } from "@/modules/wallet";
import { recentActivity } from "../activity";

// Reads the signed-in user's data on every request; there's no static version to show first.
export const instant = false;

export default async function DashboardPage() {
  const user = await requireUser();
  const [balance, rate, activity, sells] = await Promise.all([
    getBalance(user.id),
    getCurrentRate().catch((e: unknown) =>
      e instanceof AppError ? null : Promise.reject(e),
    ),
    recentActivity(user.id, 5),
    listUserWithdrawals(user.id, 1),
  ]);
  // U-4: what the balance is worth if sold now, rounded down (the user receives it).
  const worthPaise =
    rate && balance.availableRp > 0n
      ? payoutFor(rp(balance.availableRp), rate.sell)
      : null;
  // One open sell at most (decision 1); it's the newest if it exists.
  const openSell = sells.find(
    (w) => w.status === "PENDING" || w.status === "PROCESSING",
  );

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-5">
      <h1 className="sr-only">Home</h1>

      {/* Wallet pass: the balance on a solid card, like a card in a phone wallet. */}
      <section
        aria-labelledby="balance"
        className="bg-primary text-primary-foreground flex min-h-48 flex-col justify-between gap-6 rounded-3xl p-5"
      >
        <div className="flex items-start justify-between gap-3">
          <span className="text-lg font-semibold tracking-tight">RPay</span>
          <span className="truncate text-sm opacity-90">{user.name}</span>
        </div>
        <div>
          <h2 id="balance" className="text-sm opacity-90">
            Available balance
          </h2>
          <p className="text-4xl font-bold tracking-tight">
            <RpAmount rp={balance.availableRp} />
          </p>
          {(worthPaise !== null || balance.lockedRp > 0n) && (
            <p className="mt-1 text-sm opacity-90">
              {worthPaise !== null && (
                <>
                  Worth <Money paise={worthPaise} />
                </>
              )}
              {worthPaise !== null && balance.lockedRp > 0n && " · "}
              {balance.lockedRp > 0n && (
                <>
                  <RpAmount rp={balance.lockedRp} /> held for a sell
                </>
              )}
            </p>
          )}
        </div>
      </section>

      <div className="grid grid-cols-2 gap-3">
        <Button asChild size="lg" className="h-12 text-base">
          <Link href="/buy">
            <ArrowDownLeft aria-hidden /> Buy RP
          </Link>
        </Button>
        <Button asChild size="lg" variant="secondary" className="h-12 text-base">
          <Link href="/sell">
            <ArrowUpRight aria-hidden /> Sell RP
          </Link>
        </Button>
      </div>

      {rate && (
        <p className="text-muted-foreground text-center text-xs tabular-nums">
          Today: buy at ₹{rateToDecimal(rate.buy)}, sell at ₹
          {rateToDecimal(rate.sell)} per RP
        </p>
      )}

      {openSell && (
        <Link
          href={`/sell/${openSell.id}`}
          className="bg-card hover:bg-muted/50 flex items-center justify-between gap-3 rounded-2xl border p-4 transition-colors"
        >
          <div className="min-w-0">
            <p className="text-sm font-medium">
              Selling <RpAmount rp={openSell.rpAmount} /> for{" "}
              <Money paise={openSell.inrPaise} />
            </p>
            <p className="text-muted-foreground text-xs">
              {openSell.status === "PENDING"
                ? "Waiting for an admin. Tap to see or cancel."
                : "An admin is sending your money."}
            </p>
          </div>
          <StatusBadge status={openSell.status} />
        </Link>
      )}

      <section aria-labelledby="activity">
        <div className="mb-3 flex items-center justify-between">
          <h2
            id="activity"
            className="text-muted-foreground text-sm font-medium"
          >
            Recent activity
          </h2>
          {activity.length > 0 && (
            <Link
              href="/history"
              className="text-primary text-sm font-medium hover:underline"
            >
              See all
            </Link>
          )}
        </div>
        {activity.length ? (
          <ActivityList items={activity} />
        ) : (
          <div className="text-muted-foreground rounded-lg border border-dashed px-4 py-10 text-center text-sm">
            Your buys and sells will show up here.
          </div>
        )}
      </section>
    </div>
  );
}
