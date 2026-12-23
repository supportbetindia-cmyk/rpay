"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { cancelDepositAction } from "../actions";

export function CancelButton({ depositId }: { depositId: string }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  return (
    <div className="flex flex-col gap-2">
      <Button
        type="button"
        variant="ghost"
        className="text-muted-foreground h-10"
        disabled={pending}
        onClick={async () => {
          if (
            !window.confirm(
              "Cancel this order? Only cancel if you haven't paid.",
            )
          )
            return;
          setPending(true);
          const result = await cancelDepositAction({ depositId });
          setPending(false);
          if (result.ok) router.refresh();
          else setError(result.message);
        }}
      >
        {pending ? "Cancelling…" : "Cancel order"}
      </Button>
      {error && (
        <p role="alert" className="text-destructive text-center text-sm">
          {error}
        </p>
      )}
    </div>
  );
}
