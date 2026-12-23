"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { cancelWithdrawalAction } from "../actions";

export function CancelSellButton({ withdrawalId }: { withdrawalId: string }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  return (
    <div className="flex flex-col gap-2">
      <Button
        type="button"
        variant="outline"
        className="h-10"
        disabled={pending}
        onClick={async () => {
          if (
            !window.confirm(
              "Cancel this sell? Your RP goes back to your balance.",
            )
          )
            return;
          setPending(true);
          const result = await cancelWithdrawalAction({ withdrawalId });
          setPending(false);
          if (result.ok) router.refresh();
          else {
            setError(result.message); // e.g. an admin picked it up meanwhile
            router.refresh();
          }
        }}
      >
        {pending ? "Cancelling…" : "Cancel sell"}
      </Button>
      {error && (
        <p role="alert" className="text-destructive text-center text-sm">
          {error}
        </p>
      )}
    </div>
  );
}
