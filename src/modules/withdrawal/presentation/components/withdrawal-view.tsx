import Link from "next/link";
import { DateTime } from "@/components/date-time";
import { Money, RpAmount } from "@/components/money";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { rateToDecimal } from "@/core/money";
import type { Withdrawal } from "../../application/ports";
import { CancelSellButton } from "./cancel-sell-button";
import { destinationLabel } from "./destination";

/** What the seller sees for one sell, depending on where it is in its life. */
export function WithdrawalView({ withdrawal: w }: { withdrawal: Withdrawal }) {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-muted-foreground text-sm">Sell {w.reference}</p>
          <h1 className="text-2xl font-semibold tracking-tight">
            <Money paise={w.inrPaise} />
          </h1>
          <p className="text-muted-foreground text-sm">
            for <RpAmount rp={w.rpAmount} />
          </p>
        </div>
        <StatusBadge status={w.status} />
      </div>

      {w.status === "PENDING" && (
        <Notice>
          Your RP is held. An admin will send the money soon, usually within 24
          hours. You can cancel until they pick it up.
        </Notice>
      )}
      {w.status === "PROCESSING" && (
        <Notice>
          An admin is sending your money now. It can no longer be cancelled.
        </Notice>
      )}
      {w.status === "PAID" && (
        <Notice tone="done">
          <Money paise={w.inrPaise} /> was sent to{" "}
          {destinationLabel(w.payoutSnapshot)}. Use the payout reference below
          if you need to check with your bank.
        </Notice>
      )}
      {w.status === "REJECTED" && (
        <Notice tone="failed">
          This sell was rejected: {w.rejectReason}. Your{" "}
          <RpAmount rp={w.rpAmount} /> is back in your balance.
        </Notice>
      )}
      {w.status === "CANCELLED" && (
        <Notice>
          You cancelled this sell. Your RP is back in your balance.
        </Notice>
      )}

      <dl className="flex flex-col gap-2 rounded-lg border p-4 text-sm">
        <Row label="You receive">
          <Money paise={w.inrPaise} className="font-medium" />
        </Row>
        <Row label="Rate">
          <span className="tabular-nums">₹{rateToDecimal(w.rate)} per RP</span>
        </Row>
        <Row label="Paid to">
          <span className="break-all">
            {destinationLabel(w.payoutSnapshot)} · {w.payoutSnapshot.holderName}
          </span>
        </Row>
        {w.payoutRef && (
          <Row label="Payout reference">
            <span className="break-all tabular-nums">{w.payoutRef}</span>
          </Row>
        )}
        <Row label="Created">
          <DateTime value={w.createdAt} />
        </Row>
        {w.paidAt && (
          <Row label="Paid">
            <DateTime value={w.paidAt} />
          </Row>
        )}
      </dl>

      {w.status === "PENDING" && <CancelSellButton withdrawalId={w.id} />}
      {(w.status === "PAID" ||
        w.status === "REJECTED" ||
        w.status === "CANCELLED") && (
        <Button asChild variant="outline" size="lg" className="h-11">
          <Link href="/sell">Sell more RP</Link>
        </Button>
      )}
    </div>
  );
}

function Row({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-4">
      <dt className="text-muted-foreground shrink-0">{label}</dt>
      <dd className="min-w-0 text-right">{children}</dd>
    </div>
  );
}

function Notice({
  tone = "info",
  children,
}: {
  tone?: "info" | "done" | "failed";
  children: React.ReactNode;
}) {
  const style = {
    info: "bg-muted text-foreground",
    done: "bg-success/10 text-foreground",
    failed: "bg-destructive/10 text-foreground",
  }[tone];
  return <p className={`rounded-lg p-4 text-sm ${style}`}>{children}</p>;
}
