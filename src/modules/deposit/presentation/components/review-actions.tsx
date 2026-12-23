"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { Money, RpAmount } from "@/components/money";
import { ActionError, type ActionFailure } from "@/components/action-error";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { approveDepositAction, rejectDepositAction } from "../actions";

type Props = {
  depositId: string;
  reference: string;
  inrPaise: bigint;
  rpAmount: bigint;
  utr: string;
  upiId: string;
};

/** Approve / reject with a confirmation that repeats exactly what the admin must match. */
export function ReviewActions(p: Props) {
  const router = useRouter();
  const approveRef = useRef<HTMLDialogElement>(null);
  const rejectRef = useRef<HTMLDialogElement>(null);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<ActionFailure | null>(null);
  const [pending, setPending] = useState(false);

  async function run(action: () => ReturnType<typeof approveDepositAction>) {
    setPending(true);
    setError(null);
    const result = await action();
    setPending(false);
    if (result.ok) {
      approveRef.current?.close();
      rejectRef.current?.close();
      router.refresh();
    } else {
      setError(result); // e.g. "This order was already reviewed" from another tab
      router.refresh();
    }
  }

  const summary = (
    <dl className="bg-muted/50 my-4 flex flex-col gap-1.5 rounded-lg p-3 text-sm">
      <div className="flex justify-between gap-4">
        <dt className="text-muted-foreground">Amount</dt>
        <dd className="font-semibold">
          <Money paise={p.inrPaise} />
        </dd>
      </div>
      <div className="flex justify-between gap-4">
        <dt className="text-muted-foreground">UTR</dt>
        <dd className="font-medium tabular-nums">{p.utr}</dd>
      </div>
      <div className="flex justify-between gap-4">
        <dt className="text-muted-foreground">Paid to</dt>
        <dd className="break-all">{p.upiId}</dd>
      </div>
    </dl>
  );

  const dialogClass =
    "bg-card text-foreground m-auto w-[min(26rem,calc(100%-2rem))] rounded-xl border p-5 shadow-lg backdrop:bg-black/40";

  return (
    <div className="flex flex-col gap-2">
      <div className="flex gap-2">
        <Button
          className="h-10 flex-1"
          onClick={() => (setError(null), approveRef.current?.showModal())}
        >
          Approve
        </Button>
        <Button
          variant="outline"
          className="h-10 flex-1"
          onClick={() => (setError(null), rejectRef.current?.showModal())}
        >
          Reject
        </Button>
      </div>
      <ActionError error={error} />

      <dialog
        ref={approveRef}
        className={dialogClass}
        aria-labelledby={`approve-${p.depositId}`}
      >
        <h2 id={`approve-${p.depositId}`} className="text-lg font-semibold">
          Approve {p.reference}?
        </h2>
        <p className="text-muted-foreground mt-1 text-sm">
          Only approve if this exact amount and UTR are on the bank statement.
          This adds <RpAmount rp={p.rpAmount} /> to the user&apos;s balance.
        </p>
        {summary}
        <ActionError error={error} className="mb-3" />
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={() => approveRef.current?.close()}>
            Back
          </Button>
          <Button
            disabled={pending}
            onClick={() =>
              run(() => approveDepositAction({ depositId: p.depositId }))
            }
          >
            {pending ? "Approving…" : "Yes, it's on the statement"}
          </Button>
        </div>
      </dialog>

      <dialog
        ref={rejectRef}
        className={dialogClass}
        aria-labelledby={`reject-${p.depositId}`}
      >
        <h2 id={`reject-${p.depositId}`} className="text-lg font-semibold">
          Reject {p.reference}?
        </h2>
        <p className="text-muted-foreground mt-1 text-sm">
          No RP is added, and this UTR can never be used again. The user sees
          your reason.
        </p>
        {summary}
        <div className="mb-4 flex flex-col gap-1.5">
          <Label htmlFor={`reason-${p.depositId}`}>Reason</Label>
          <textarea
            id={`reason-${p.depositId}`}
            rows={3}
            maxLength={500}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="No payment with this UTR on the statement"
            className="border-input bg-background focus-visible:ring-ring/50 rounded-lg border px-3 py-2 text-sm outline-none focus-visible:ring-3"
          />
        </div>
        <ActionError error={error} className="mb-3" />
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={() => rejectRef.current?.close()}>
            Back
          </Button>
          <Button
            variant="destructive"
            disabled={pending}
            onClick={() =>
              run(() => rejectDepositAction({ depositId: p.depositId, reason }))
            }
          >
            {pending ? "Rejecting…" : "Reject payment"}
          </Button>
        </div>
      </dialog>
    </div>
  );
}
