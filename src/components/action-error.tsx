"use client";

import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export type ActionFailure = { code: string; message: string };

/** An action's error: plain text, or "Sign in again" for REAUTH_REQUIRED (admin spec P9). */
export function ActionError({
  error,
  className,
}: {
  error: ActionFailure | null;
  className?: string;
}) {
  const router = useRouter();
  if (!error) return null;
  return (
    <div
      role="alert"
      className={cn(
        "text-destructive flex flex-col items-start gap-2 text-sm",
        className,
      )}
    >
      <p>{error.message}</p>
      {error.code === "REAUTH_REQUIRED" && (
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => {
            const here = window.location.pathname + window.location.search;
            router.push(`/sign-in?reauth=1&next=${encodeURIComponent(here)}`);
          }}
        >
          Sign in again
        </Button>
      )}
    </div>
  );
}
