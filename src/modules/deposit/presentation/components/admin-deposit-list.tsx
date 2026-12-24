import Link from "next/link";
import { DateTime } from "@/components/date-time";
import { Money, RpAmount } from "@/components/money";
import { StatusBadge } from "@/components/status-badge";
import { rateToDecimal, type Rate } from "@/core/money";
import type { DepositStatus } from "../../application/ports";
import { isExpired } from "../../domain/expiry";
import { ReviewActions } from "./review-actions";

type Item = {
  id: string;
  userId: string;
  reference: string;
  status: DepositStatus;
  rpAmount: bigint;
  inrPaise: bigint;
  rate: Rate;
  utr: string | null;
  appTxnId: string | null;
  submittedAt: Date | null;
  createdAt: Date;
  reviewedAt: Date | null;
  rejectReason: string | null;
  expiresAt: Date;
  upiId: string;
  reviewedByName: string | null;
  user: { name: string; email: string; phoneNumber: string | null };
};

/** Admin queue rows. Review buttons only for FINANCE+ (the server checks the role again). */
export function AdminDepositList({
  items,
  canReview,
  viewerId,
}: {
  items: Item[];
  canReview: boolean;
  viewerId: string;
}) {
  if (!items.length) {
    return (
      <p className="text-muted-foreground rounded-lg border border-dashed px-4 py-10 text-center text-sm">
        Nothing here.
      </p>
    );
  }
  const now = new Date();
  return (
    <ul className="grid gap-3 lg:grid-cols-2">
      {items.map((d) => (
        <li key={d.id} className="flex flex-col gap-3 rounded-lg border p-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xl font-semibold">
                <Money paise={d.inrPaise} />
              </p>
              <p className="text-muted-foreground text-sm">
                <RpAmount rp={d.rpAmount} /> at ₹{rateToDecimal(d.rate)} ·{" "}
                {d.reference}
                {" · "}
                <Link
                  href={`/admin/audit?entityType=deposit&entityId=${d.id}`}
                  className="text-primary hover:underline"
                >
                  History
                </Link>
              </p>
            </div>
            {/* Same rule as the user's screens: an open order past its expiry reads as expired. */}
            <StatusBadge
              status={
                d.status === "AWAITING_PAYMENT" && isExpired(d.expiresAt, now)
                  ? "EXPIRED"
                  : d.status
              }
            />
          </div>

          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
            <dt className="text-muted-foreground">User</dt>
            <dd className="min-w-0 truncate">
              {d.user.name} · {d.user.email}
              {d.user.phoneNumber ? ` · ${d.user.phoneNumber}` : ""}
            </dd>
            <dt className="text-muted-foreground">UTR</dt>
            <dd className="font-medium tabular-nums">{d.utr ?? "—"}</dd>
            {d.appTxnId && (
              <>
                <dt className="text-muted-foreground">App txn ID</dt>
                <dd className="break-all">{d.appTxnId}</dd>
              </>
            )}
            <dt className="text-muted-foreground">Paid to</dt>
            <dd className="break-all">{d.upiId}</dd>
            <dt className="text-muted-foreground">
              {d.submittedAt ? "Submitted" : "Created"}
            </dt>
            <dd>
              <DateTime value={d.submittedAt ?? d.createdAt} />
            </dd>
            {d.reviewedAt && (
              <>
                <dt className="text-muted-foreground">Reviewed</dt>
                <dd>
                  <DateTime value={d.reviewedAt} />
                  {d.reviewedByName ? ` by ${d.reviewedByName}` : ""}
                </dd>
              </>
            )}
            {d.rejectReason && (
              <>
                <dt className="text-muted-foreground">Reason</dt>
                <dd>{d.rejectReason}</dd>
              </>
            )}
          </dl>

          {canReview &&
            d.status === "UNDER_REVIEW" &&
            d.userId === viewerId && (
              <p className="bg-muted rounded-lg p-3 text-sm">
                This is your own deposit. Another admin must review it.
              </p>
            )}
          {canReview &&
            d.status === "UNDER_REVIEW" &&
            d.utr &&
            d.userId !== viewerId && (
              <ReviewActions
                depositId={d.id}
                reference={d.reference}
                inrPaise={d.inrPaise}
                rpAmount={d.rpAmount}
                utr={d.utr}
                upiId={d.upiId}
              />
            )}
        </li>
      ))}
    </ul>
  );
}
