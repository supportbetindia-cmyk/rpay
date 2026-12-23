"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { Money } from "@/components/money";
import { ActionError, type ActionFailure } from "@/components/action-error";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  approveWithdrawalAction,
  claimWithdrawalAction,
  markPaidAction,
  rejectWithdrawalAction,
} from "../actions";

type Props = {
  withdrawalId: string;
  reference: string;
  inrPaise: bigint;
  destination: string;
  /** claim: PENDING. approve: second admin. finish: the claimer marks paid or rejects. */
  mode: "claim" | "approve" | "finish";
  /** finish only: a second admin hasn't approved yet, so mark paid is blocked (W10). */
  awaitingApproval?: boolean;
};

type Result = Awaited<ReturnType<typeof claimWithdrawalAction>>;

export function WithdrawalReviewActions(p: Props) {
  const router = useRouter();
  const paidRef = useRef<HTMLDialogElement>(null);
  const rejectRef = useRef<HTMLDialogElement>(null);
  const [payoutRef, setPayoutRef] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<ActionFailure | null>(null);
  const [pending, setPending] = useState(false);

  async function run(action: () => Promise<Result>) {
    setPending(true);
    setError(null);
    const result = await action();
    setPending(false);
    if (result.ok) {
      paidRef.current?.close();
      rejectRef.current?.close();
    } else setError(result); // e.g. another admin got there first
    router.refresh();
  }
  const id = { withdrawalId: p.withdrawalId };

  const errorLine = <ActionError error={error} />;
  const dialogClass =
    "bg-card text-foreground m-auto w-[min(26rem,calc(100%-2rem))] rounded-xl border p-5 shadow-lg backdrop:bg-black/40";

  if (p.mode === "claim")
    return (
      <div className="flex flex-col gap-2">
        <Button
          className="h-10"
          disabled={pending}
          onClick={() => run(() => claimWithdrawalAction(id))}
        >
          {pending ? "Picking up…" : "Pick up to pay"}
        </Button>
        {errorLine}
      </div>
    );

  if (p.mode === "approve")
    return (
      <div className="flex flex-col gap-2">
        <Button
          variant="outline"
          className="h-10"
          disabled={pending}
          onClick={() => {
            if (
              window.confirm(
                `Approve ${p.reference} as second admin? The claimer can then mark it paid.`,
              )
            )
              run(() => approveWithdrawalAction(id));
          }}
        >
          {pending ? "Approving…" : "Approve as second admin"}
        </Button>
        {errorLine}
      </div>
    );

  return (
    <div className="flex flex-col gap-2">
      {p.awaitingApproval && (
        <p className="bg-warning/20 rounded-lg p-3 text-sm">
          ₹10,000 or more: a second admin must approve before you mark it paid.
          Don&apos;t send the money yet.
        </p>
      )}
      <div className="flex gap-2">
        <Button
          className="h-10 flex-1"
          disabled={p.awaitingApproval}
          onClick={() => (setError(null), paidRef.current?.showModal())}
        >
          Mark paid
        </Button>
        <Button
          variant="outline"
          className="h-10 flex-1"
          onClick={() => (setError(null), rejectRef.current?.showModal())}
        >
          Reject
        </Button>
      </div>
      {errorLine}

      <dialog
        ref={paidRef}
        className={dialogClass}
        aria-labelledby={`paid-${p.withdrawalId}`}
      >
        <h2 id={`paid-${p.withdrawalId}`} className="text-lg font-semibold">
          Mark {p.reference} paid?
        </h2>
        <p className="text-muted-foreground mt-1 text-sm">
          Only after you&apos;ve sent exactly <Money paise={p.inrPaise} /> to{" "}
          <span className="break-all">{p.destination}</span>. This takes the RP
          from the seller and can&apos;t be undone.
        </p>
        <div className="my-4 flex flex-col gap-1.5">
          <Label htmlFor={`ref-${p.withdrawalId}`}>
            Payout reference (UTR / IMPS ref)
          </Label>
          <Input
            id={`ref-${p.withdrawalId}`}
            autoComplete="off"
            value={payoutRef}
            onChange={(e) => setPayoutRef(e.target.value)}
            placeholder="412345678901"
            className="tabular-nums"
          />
        </div>
        {errorLine}
        <div className="mt-3 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => paidRef.current?.close()}>
            Back
          </Button>
          <Button
            disabled={pending || !payoutRef.trim()}
            onClick={() => run(() => markPaidAction({ ...id, payoutRef }))}
          >
            {pending ? "Saving…" : "Yes, money sent"}
          </Button>
        </div>
      </dialog>

      <dialog
        ref={rejectRef}
        className={dialogClass}
        aria-labelledby={`reject-${p.withdrawalId}`}
      >
        <h2 id={`reject-${p.withdrawalId}`} className="text-lg font-semibold">
          Reject {p.reference}?
        </h2>
        <p className="text-muted-foreground mt-1 text-sm">
          Only if you did not send any money. The RP goes back to the seller,
          who sees your reason.
        </p>
        <div className="my-4 flex flex-col gap-1.5">
          <Label htmlFor={`reason-${p.withdrawalId}`}>Reason</Label>
          <textarea
            id={`reason-${p.withdrawalId}`}
            rows={3}
            maxLength={500}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Bank account details are wrong"
            className="border-input bg-background focus-visible:ring-ring/50 rounded-lg border px-3 py-2 text-sm outline-none focus-visible:ring-3"
          />
        </div>
        {errorLine}
        <div className="mt-3 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => rejectRef.current?.close()}>
            Back
          </Button>
          <Button
            variant="destructive"
            disabled={pending}
            onClick={() => run(() => rejectWithdrawalAction({ ...id, reason }))}
          >
            {pending ? "Rejecting…" : "Reject sell"}
          </Button>
        </div>
      </dialog>
    </div>
  );
}
