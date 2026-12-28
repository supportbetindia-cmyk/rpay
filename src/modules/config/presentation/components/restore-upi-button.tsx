"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ActionError, type ActionFailure } from "@/components/action-error";
import { Button } from "@/components/ui/button";
import { restoreUpiAccountAction } from "../actions";

/** Brings a removed UPI ID back, switched off (C8). No confirm: it takes no buys until switched on. */
export function RestoreUpiButton({ id }: { id: string }) {
  const router = useRouter();
  const [error, setError] = useState<ActionFailure | null>(null);
  const [pending, setPending] = useState(false);

  async function restore() {
    setPending(true);
    setError(null);
    const result = await restoreUpiAccountAction({ id });
    setPending(false);
    if (!result.ok) setError(result);
    router.refresh();
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <Button
        variant="outline"
        className="h-9"
        disabled={pending}
        onClick={() => void restore()}
      >
        {pending ? "Restoring…" : "Restore"}
      </Button>
      <ActionError error={error} />
    </div>
  );
}
