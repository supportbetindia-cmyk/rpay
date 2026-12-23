import Link from "next/link";
import { Money, RpAmount } from "@/components/money";
import { AppError } from "@/core/errors";
import { requireUser } from "@/modules/auth";
import { getCurrentRate, isPaused } from "@/modules/config";
import { listUserPayoutMethods } from "@/modules/payout-method";
import { listUserWithdrawals, SellForm } from "@/modules/withdrawal";
import { getBalance } from "@/modules/wallet";

// Reads the signed-in user's data on every request; there's no static version to show first.
export const instant = false;

export default async function SellPage() {
  const user = await requireUser();
  const [rate, paused, balance, methods, recent] = await Promise.all([
    getCurrentRate().catch((e: unknown) =>
      e instanceof AppError ? null : Promise.reject(e),
    ),
    isPaused("sell"),
    getBalance(user.id),
    listUserPayoutMethods(user.id),
    listUserWithdrawals(user.id, 5),
  ]);
  const open = recent.find(
    (w) => w.status === "PENDING" || w.status === "PROCESSING",
  );

  return (
    <div className="mx-auto flex max-w-md flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Sell RP</h1>
        <p className="text-muted-foreground text-sm">
          Get rupees in your bank account or UPI. Available:{" "}
          <RpAmount rp={balance.availableRp} className="text-foreground" />
        </p>
      </div>

      {open ? (
        <div className="flex flex-col gap-3 rounded-lg border p-4">
          <p className="text-sm">
            You have an open sell of{" "}
            <Money paise={open.inrPaise} className="font-medium" />. Wait for it
            to finish or cancel it before starting another.
          </p>
          <Link
            href={`/sell/${open.id}`}
            className="text-primary text-sm font-medium hover:underline"
          >
            See that sell
          </Link>
        </div>
      ) : paused ? (
        <p className="bg-muted rounded-lg p-4 text-sm">
          Selling is paused right now. Please try again later.
        </p>
      ) : !rate ? (
        <p className="bg-muted rounded-lg p-4 text-sm">
          Selling is unavailable right now. Please try again later.
        </p>
      ) : balance.availableRp === 0n ? (
        <div className="flex flex-col gap-3 rounded-lg border border-dashed p-4 text-sm">
          <p>You have no RP to sell yet.</p>
          <Link
            href="/buy"
            className="text-primary font-medium hover:underline"
          >
            Buy RP
          </Link>
        </div>
      ) : (
        <SellForm
          sellRate={rate.sell}
          availableRp={balance.availableRp}
          now={new Date()}
          methods={methods.map((m) => ({
            id: m.id,
            label:
              m.type === "BANK"
                ? `${m.ifsc} •••• ${m.accountLast4}`
                : (m.upiId ?? "UPI"),
            detail: `${m.type === "BANK" ? "Bank account" : "UPI"} · ${m.holderName}`,
            usableAfter: m.usableAfter,
          }))}
        />
      )}
    </div>
  );
}
