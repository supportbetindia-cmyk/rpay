"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { removePayoutMethodAction } from "../actions";

export function RemovePayoutButton({
  id,
  label,
}: {
  id: string;
  label: string;
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  return (
    <div className="flex flex-col items-end gap-1">
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="text-muted-foreground"
        aria-label={`Remove ${label}`}
        disabled={pending}
        onClick={async () => {
          if (
            !window.confirm(
              `Remove ${label}? Sells already placed still pay out to it.`,
            )
          )
            return;
          setPending(true);
          const result = await removePayoutMethodAction({ id });
          setPending(false);
          if (result.ok) router.refresh();
          else setError(result.message);
        }}
      >
        {pending ? "Removing…" : "Remove"}
      </Button>
      {error && (
        <p role="alert" className="text-destructive text-xs">
          {error}
        </p>
      )}
    </div>
  );
}
