import Link from "next/link";
import { DateTime } from "@/components/date-time";
import { Money, RpAmount } from "@/components/money";
import { StatusBadge } from "@/components/status-badge";
import { UpiQr } from "@/components/upi-qr";
import { Button } from "@/components/ui/button";
import { paise, rateToDecimal } from "@/core/money";
import { upiAppLink, UPI_APPS, upiPayUri } from "@/core/upi";
import type { Deposit } from "../../application/ports";
import { isExpired, payByFor } from "../../domain/expiry";
import { CancelButton } from "./cancel-button";
import { CopyButton } from "./copy-button";
import { UtrForm } from "./utr-form";

type Props = {
  deposit: Deposit & { upiAccount: { upiId: string; payeeName: string } };
};

/** What the user sees for one order, depending on where it is in its life. */
export async function DepositView({ deposit: d }: Props) {
  // An open order past its expiry is shown as expired; it's saved as EXPIRED on the next action.
  const status =
    d.status === "AWAITING_PAYMENT" && isExpired(d.expiresAt, new Date())
      ? "EXPIRED"
      : d.status;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-muted-foreground text-sm">Order {d.reference}</p>
          <h1 className="text-2xl font-semibold tracking-tight">
            <RpAmount rp={d.rpAmount} />
          </h1>
        </div>
        <StatusBadge status={status} />
      </div>

      {status === "AWAITING_PAYMENT" && <PayStep deposit={d} />}

      {status === "UNDER_REVIEW" && (
        <Notice>
          We&apos;re checking your payment against our bank statement. Your RP
          will be added once it&apos;s confirmed, usually within a few minutes
          during working hours.
        </Notice>
      )}
      {status === "APPROVED" && (
        <Notice tone="done">
          <RpAmount rp={d.rpAmount} /> was added to your balance.
        </Notice>
      )}
      {status === "REJECTED" && (
        <Notice tone="failed">
          We couldn&apos;t confirm this payment: {d.rejectReason}. If you did
          pay, contact support with your UTR.
        </Notice>
      )}
      {(status === "EXPIRED" || status === "CANCELLED") && (
        <Notice>
          {status === "EXPIRED"
            ? "This order ran out of time. If you already paid, contact support with your UTR."
            : "You cancelled this order."}
        </Notice>
      )}

      <dl className="flex flex-col gap-2 rounded-lg border p-4 text-sm">
        <Row label="Amount">
          <Money paise={d.inrPaise} />
        </Row>
        <Row label="Rate">
          <span className="tabular-nums">₹{rateToDecimal(d.rate)} per RP</span>
        </Row>
        {d.utr && (
          <Row label="UTR">
            <span className="tabular-nums">{d.utr}</span>
          </Row>
        )}
        <Row label="Created">
          <DateTime value={d.createdAt} />
        </Row>
      </dl>

      {status !== "AWAITING_PAYMENT" && status !== "UNDER_REVIEW" && (
        <Button asChild variant="outline" size="lg" className="h-11">
          <Link href="/buy">Buy more RP</Link>
        </Button>
      )}
    </div>
  );
}

function PayStep({ deposit: d }: Props) {
  const uri = upiPayUri({
    upiId: d.upiAccount.upiId,
    payeeName: d.upiAccount.payeeName,
    amount: paise(d.inrPaise),
    reference: d.reference,
  });
  return (
    <>
      <section className="flex flex-col items-center gap-4 rounded-lg border p-5">
        <UpiQr uri={uri} label={`UPI QR code to pay ${d.upiAccount.upiId}`} />
        <div className="text-center">
          <p className="text-muted-foreground text-sm">Pay exactly</p>
          <p className="text-3xl font-semibold">
            <Money paise={d.inrPaise} />
          </p>
        </div>
        <dl className="flex w-full flex-col gap-1 text-sm">
          <Row label="To UPI ID">
            <span className="flex items-center gap-1">
              <span className="break-all">{d.upiAccount.upiId}</span>
              <CopyButton value={d.upiAccount.upiId} label="UPI ID" />
            </span>
          </Row>
          <Row label="Note / reference">
            <span className="flex items-center gap-1">
              <span className="tabular-nums">{d.reference}</span>
              <CopyButton value={d.reference} label="reference" />
            </span>
          </Row>
        </dl>
        {/* Phones only: opens the chosen UPI app with everything prefilled. */}
        <nav aria-label="Pay with" className="w-full md:hidden">
          <p className="text-muted-foreground mb-2 text-center text-sm">
            Pay with
          </p>
          <div className="grid grid-cols-2 gap-2">
            {UPI_APPS.map((app) => (
              <Button key={app.name} asChild variant="outline" className="h-11">
                <a href={upiAppLink(uri, app.scheme)}>{app.name}</a>
              </Button>
            ))}
          </div>
        </nav>
        <p className="text-muted-foreground text-center text-xs">
          Pay within 30 minutes (by <DateTime value={payByFor(d.createdAt)} />
          ). You can submit the UTR until <DateTime value={d.expiresAt} />.
        </p>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="font-medium">After paying</h2>
        <UtrForm depositId={d.id} />
        <CancelButton depositId={d.id} />
      </section>
    </>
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
      <dd className="text-right">{children}</dd>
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
