import Link from "next/link";
import { DateTime } from "@/components/date-time";
import { Money, RpAmount } from "@/components/money";
import { StatusBadge } from "@/components/status-badge";
import { UpiQr } from "@/components/upi-qr";
import { paise, rateToDecimal } from "@/core/money";
import { upiPayUri } from "@/core/upi";
import { decryptAccountNumber } from "@/modules/payout-method";
import type { Withdrawal } from "../../application/ports";
import { needsSecondAdmin } from "../../domain/limits";
import { destinationLabel } from "./destination";
import { ReleaseSellButton } from "./release-sell-button";
import { WithdrawalReviewActions } from "./review-actions";

type Item = Withdrawal & {
  user: { name: string; email: string; phoneNumber: string | null };
  claimedByName: string | null;
  approvedByName: string | null;
};

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Admin queue rows. Full account details (and the UPI QR) only for the admin who
 * picked the sell up, while it's processing (decision 5). The server re-checks every rule.
 */
export function AdminWithdrawalList({
  items,
  canReview,
  canOverride,
  viewerId,
}: {
  items: Item[];
  canReview: boolean;
  /** ADMIN+: may hand back someone else's pick-up (admin spec decision 3). */
  canOverride: boolean;
  viewerId: string;
}) {
  if (!items.length)
    return (
      <p className="text-muted-foreground rounded-lg border border-dashed px-4 py-10 text-center text-sm">
        Nothing here.
      </p>
    );

  const now = new Date().getTime();
  return (
    <ul className="grid gap-3 lg:grid-cols-2">
      {items.map((w) => {
        const s = w.payoutSnapshot;
        const open = w.status === "PENDING" || w.status === "PROCESSING";
        const overdue = open && now - w.createdAt.getTime() > DAY_MS;
        const own = w.userId === viewerId;
        const claimer = w.claimedById === viewerId;
        const showFull = w.status === "PROCESSING" && claimer && canReview;
        const twoAdmins = needsSecondAdmin(w.inrPaise);
        const awaitingApproval = twoAdmins && !w.approvedById;

        const mode =
          !canReview || own
            ? null
            : w.status === "PENDING"
              ? ("claim" as const)
              : w.status === "PROCESSING" && claimer
                ? ("finish" as const)
                : w.status === "PROCESSING" && awaitingApproval
                  ? ("approve" as const)
                  : null;

        return (
          <li key={w.id} className="flex flex-col gap-3 rounded-lg border p-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xl font-semibold">
                  <Money paise={w.inrPaise} />
                </p>
                <p className="text-muted-foreground text-sm">
                  <RpAmount rp={w.rpAmount} /> at ₹{rateToDecimal(w.rate)} ·{" "}
                  {w.reference}
                  {" · "}
                  <Link
                    href={`/admin/audit?entityType=withdrawal&entityId=${w.id}`}
                    className="text-primary hover:underline"
                  >
                    History
                  </Link>
                </p>
              </div>
              <div className="flex flex-col items-end gap-1">
                <StatusBadge status={w.status} />
                {overdue && (
                  <span className="text-destructive text-xs font-medium">
                    Over 24 h
                  </span>
                )}
              </div>
            </div>

            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
              <dt className="text-muted-foreground">Seller</dt>
              <dd className="min-w-0 truncate">
                {w.user.name} · {w.user.email}
                {w.user.phoneNumber ? ` · ${w.user.phoneNumber}` : ""}
              </dd>
              <dt className="text-muted-foreground">Pay to</dt>
              <dd className="min-w-0 break-all">
                {showFull && s.type === "BANK" && s.accountNumberEnc ? (
                  <span className="font-medium tabular-nums">
                    {decryptAccountNumber(s.accountNumberEnc)} · {s.ifsc}
                  </span>
                ) : (
                  destinationLabel(s)
                )}
                {" · "}
                {s.holderName}
              </dd>
              <dt className="text-muted-foreground">Created</dt>
              <dd>
                <DateTime value={w.createdAt} />
              </dd>
              {w.claimedByName && (
                <>
                  <dt className="text-muted-foreground">Picked up by</dt>
                  <dd>{claimer ? "You" : w.claimedByName}</dd>
                </>
              )}
              {twoAdmins && (
                <>
                  <dt className="text-muted-foreground">Second admin</dt>
                  <dd>{w.approvedByName ?? "Not yet approved"}</dd>
                </>
              )}
              {w.payoutRef && (
                <>
                  <dt className="text-muted-foreground">Payout ref</dt>
                  <dd className="break-all tabular-nums">{w.payoutRef}</dd>
                </>
              )}
              {w.rejectReason && (
                <>
                  <dt className="text-muted-foreground">Reason</dt>
                  <dd>{w.rejectReason}</dd>
                </>
              )}
            </dl>

            {showFull && s.type === "UPI" && s.upiId && !awaitingApproval && (
              <div className="flex flex-col items-center gap-2 rounded-lg border p-4">
                <UpiQr
                  uri={upiPayUri({
                    upiId: s.upiId,
                    payeeName: s.holderName,
                    amount: paise(w.inrPaise),
                    reference: w.reference,
                  })}
                  label={`UPI QR code to pay ${s.upiId}`}
                />
                <p className="text-muted-foreground text-center text-xs">
                  Scan with the business UPI app. Amount and reference are
                  filled in.
                </p>
              </div>
            )}

            {canReview && own && open && (
              <p className="bg-muted rounded-lg p-3 text-sm">
                This is your own sell. Another admin must handle it.
              </p>
            )}
            {mode && (
              <WithdrawalReviewActions
                withdrawalId={w.id}
                reference={w.reference}
                inrPaise={w.inrPaise}
                destination={
                  showFull && s.type === "UPI"
                    ? (s.upiId ?? "")
                    : destinationLabel(s)
                }
                mode={mode}
                awaitingApproval={mode === "finish" && awaitingApproval}
              />
            )}
            {canReview &&
              !own &&
              w.status === "PROCESSING" &&
              (claimer || canOverride) && (
                <ReleaseSellButton
                  withdrawalId={w.id}
                  reference={w.reference}
                />
              )}
          </li>
        );
      })}
    </ul>
  );
}
