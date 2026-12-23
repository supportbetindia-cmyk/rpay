import Link from "next/link";
import { RpAmount } from "@/components/money";
import { AppError } from "@/core/errors";
import { requireUser } from "@/modules/auth";
import { getCurrentRate, isPaused } from "@/modules/config";
import { BuyForm, isExpired, listUserDeposits } from "@/modules/deposit";

// Reads the signed-in user's data on every request; there's no static version to show first.
export const instant = false;

export default async function BuyPage() {
  const user = await requireUser();
  const [rate, paused, recent] = await Promise.all([
    getCurrentRate().catch((e: unknown) =>
      e instanceof AppError ? null : Promise.reject(e),
    ),
    isPaused("buy"),
    listUserDeposits(user.id, 5),
  ]);
  const open = recent.find(
    (d) =>
      d.status === "AWAITING_PAYMENT" && !isExpired(d.expiresAt, new Date()),
  );

  return (
    <div className="mx-auto flex max-w-md flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Buy RP</h1>
        <p className="text-muted-foreground text-sm">
          Pay by UPI. RP is added after we confirm it.
        </p>
      </div>

      {open ? (
        <div className="flex flex-col gap-3 rounded-lg border p-4">
          <p className="text-sm">
            You have an open order for{" "}
            <RpAmount rp={open.rpAmount} className="font-medium" />. Pay or
            cancel it before starting another.
          </p>
          <Link
            href={`/buy/${open.id}`}
            className="text-primary text-sm font-medium hover:underline"
          >
            Continue that order
          </Link>
        </div>
      ) : paused ? (
        <p className="bg-muted rounded-lg p-4 text-sm">
          Buying is paused right now. Please try again later.
        </p>
      ) : rate ? (
        <BuyForm buyRate={rate.buy} />
      ) : (
        <p className="bg-muted rounded-lg p-4 text-sm">
          Buying is unavailable right now. Please try again later.
        </p>
      )}
    </div>
  );
}
