"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { ActionError, type ActionFailure } from "@/components/action-error";
import { Button } from "@/components/ui/button";
import { setPauseAction } from "../actions";

const WORDS = {
  buy: { verb: "buying", items: "buys", orders: "Open orders" },
  sell: { verb: "selling", items: "sells", orders: "Open sells" },
};

/** Pausing asks first; resuming doesn't. Open orders always continue (decision 4). */
export function PauseSwitch({
  side,
  paused,
}: {
  side: "buy" | "sell";
  paused: boolean;
}) {
  const router = useRouter();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState<ActionFailure | null>(null);
  const [pending, setPending] = useState(false);
  const w = WORDS[side];

  async function set(next: boolean) {
    setPending(true);
    setError(null);
    const result = await setPauseAction({ side, paused: next });
    setPending(false);
    if (result.ok) dialogRef.current?.close();
    else setError(result);
    router.refresh();
  }

  return (
    <div className="flex flex-col items-end gap-2">
      {paused ? (
        <Button
          size="sm"
          variant="outline"
          disabled={pending}
          onClick={() => void set(false)}
        >
          {pending ? "Resuming…" : `Resume ${w.verb}`}
        </Button>
      ) : (
        <Button
          size="sm"
          variant="outline"
          onClick={() => (setError(null), dialogRef.current?.showModal())}
        >
          Pause {w.verb}
        </Button>
      )}
      <ActionError error={error} />

      <dialog
        ref={dialogRef}
        aria-labelledby={`pause-${side}`}
        className="bg-card text-foreground m-auto w-[min(26rem,calc(100%-2rem))] rounded-xl border p-5 shadow-lg backdrop:bg-black/40"
      >
        <h2 id={`pause-${side}`} className="text-lg font-semibold">
          Pause {w.verb}?
        </h2>
        <p className="text-muted-foreground mt-2 text-sm">
          New {w.items} are refused until you resume. {w.orders} continue and
          can still be finished.
        </p>
        <ActionError error={error} className="mt-3" />
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => dialogRef.current?.close()}>
            Back
          </Button>
          <Button disabled={pending} onClick={() => void set(true)}>
            {pending ? "Pausing…" : `Pause ${w.verb}`}
          </Button>
        </div>
      </dialog>
    </div>
  );
}
