import { DateTime } from "@/components/date-time";
import { StatusBadge } from "@/components/status-badge";
import { AppError } from "@/core/errors";
import { rateToDecimal, type Rate } from "@/core/money";
import { hasRole, isRole, requireRole } from "@/modules/auth";
import {
  getCurrentRate,
  isPaused,
  listRateHistory,
  PauseSwitch,
  RateForm,
} from "@/modules/config";

// Reads the signed-in user's data on every request; there's no static version to show first.
export const instant = false;

export default async function AdminSettingsPage() {
  const admin = await requireRole("SUPPORT");
  const role = admin.role ?? "USER";
  const canManage = isRole(role) && hasRole(role, "ADMIN");
  const [rate, buyingPaused, sellingPaused, history] = await Promise.all([
    getCurrentRate().catch((e: unknown) =>
      e instanceof AppError ? null : Promise.reject(e),
    ),
    isPaused("buy"),
    isPaused("sell"),
    listRateHistory(20),
  ]);

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
        <p className="text-muted-foreground text-sm">
          Rates and the switches for buying and selling.
        </p>
      </div>

      {!canManage && (
        <p className="bg-muted rounded-lg p-3 text-sm">
          You can view settings. Changing them needs the Admin role.
        </p>
      )}

      <section
        aria-labelledby="rates"
        className="flex flex-col gap-4 rounded-lg border p-4"
      >
        <h2 id="rates" className="font-semibold">
          Rates
        </h2>
        {rate ? (
          <dl className="grid grid-cols-3 gap-2 text-sm">
            <div>
              <dt className="text-muted-foreground">Buy</dt>
              <dd className="font-medium tabular-nums">
                ₹{rateToDecimal(rate.buy)}
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Sell</dt>
              <dd className="font-medium tabular-nums">
                ₹{rateToDecimal(rate.sell)}
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Spread</dt>
              <dd className="font-medium tabular-nums">
                {/* Only formatting: the spread can be 0, which rate() would refuse. */}
                ₹{rateToDecimal((rate.buy - rate.sell) as Rate)}
              </dd>
            </div>
          </dl>
        ) : (
          <p className="text-muted-foreground text-sm">No rate set yet.</p>
        )}
        {canManage && rate && (
          // key: a saved change resets the form to the new current rates
          <RateForm key={rate.id} buy={rate.buy} sell={rate.sell} />
        )}
      </section>

      <section
        aria-labelledby="switches"
        className="flex flex-col gap-3 rounded-lg border p-4"
      >
        <h2 id="switches" className="font-semibold">
          Buying and selling
        </h2>
        {(
          [
            ["buy", "Buying", buyingPaused],
            ["sell", "Selling", sellingPaused],
          ] as const
        ).map(([side, label, paused]) => (
          <div
            key={side}
            className="flex items-start justify-between gap-3 border-t pt-3 first-of-type:border-t-0 first-of-type:pt-0"
          >
            <div className="flex items-center gap-2">
              <span className="text-sm font-medium">{label}</span>
              <StatusBadge status={paused ? "PAUSED" : "ACTIVE"} />
            </div>
            {canManage && <PauseSwitch side={side} paused={paused} />}
          </div>
        ))}
      </section>

      <section aria-labelledby="history" className="flex flex-col gap-2">
        <h2 id="history" className="font-semibold">
          Rate history
        </h2>
        <ul className="divide-y rounded-lg border">
          {history.map((r) => (
            <li
              key={r.id}
              className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 p-3 text-sm"
            >
              <span className="tabular-nums">
                Buy ₹{rateToDecimal(r.buy)} · Sell ₹{rateToDecimal(r.sell)}
              </span>
              <span className="text-muted-foreground">
                <DateTime value={r.createdAt} /> · {r.createdByName ?? "Seed"}
              </span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
