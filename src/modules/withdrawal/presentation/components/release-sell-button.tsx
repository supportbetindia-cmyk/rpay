"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { ActionError, type ActionFailure } from "@/components/action-error";
import { Button } from "@/components/ui/button";
import { releaseWithdrawalAction } from "../actions";

/**
 * Hand a picked-up sell back to the queue (admin spec P10). The warning matters: once it's
 * waiting, the seller can cancel it, so this is only for sells where no money went out.
 */
export function ReleaseSellButton({
  withdrawalId,
  reference,
}: {
  withdrawalId: string;
  reference: string;
}) {
  const router = useRouter();
  const ref = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState<ActionFailure | null>(null);
  const [pending, setPending] = useState(false);

  async function release() {
    setPending(true);
    setError(null);
    const result = await releaseWithdrawalAction({ withdrawalId });
    setPending(false);
    if (result.ok) ref.current?.close();
    else setError(result);
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-2">
      <Button
        variant="outline"
        className="h-10"
        onClick={() => (setError(null), ref.current?.showModal())}
      >
        Hand back
      </Button>
      <ActionError error={error} />

      <dialog
        ref={ref}
        aria-labelledby={`release-${withdrawalId}`}
        className="bg-card text-foreground m-auto w-[min(26rem,calc(100%-2rem))] rounded-xl border p-5 shadow-lg backdrop:bg-black/40"
      >
        <h2 id={`release-${withdrawalId}`} className="text-lg font-semibold">
          Put {reference} back in the queue?
        </h2>
        <p className="text-muted-foreground mt-2 text-sm">
          <strong className="text-foreground">
            Only hand it back if you haven&apos;t sent any money.
          </strong>{" "}
          Once it&apos;s waiting, the seller can cancel it. Any second-admin
          approval is cleared.
        </p>
        <ActionError error={error} className="mt-3" />
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => ref.current?.close()}>
            Back
          </Button>
          <Button disabled={pending} onClick={() => void release()}>
            {pending ? "Handing back…" : "Yes, hand it back"}
          </Button>
        </div>
      </dialog>
    </div>
  );
}
