"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { submitUtrAction } from "../actions";

export function UtrForm({ depositId }: { depositId: string }) {
  const router = useRouter();
  const [utr, setUtr] = useState("");
  const [appTxnId, setAppTxnId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setPending(true);
    setError(null);
    const result = await submitUtrAction({ depositId, utr, appTxnId });
    setPending(false);
    if (result.ok) router.refresh();
    else setError(result.message);
  }

  return (
    <form noValidate onSubmit={onSubmit} className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="utr">UTR number</Label>
        <Input
          id="utr"
          inputMode="numeric"
          autoComplete="off"
          placeholder="4021 8836 1170"
          maxLength={20}
          value={utr}
          onChange={(e) => {
            setUtr(e.target.value);
            setError(null);
          }}
          aria-describedby="utr-help"
          aria-invalid={error ? true : undefined}
          className="h-11 tabular-nums"
        />
        <p id="utr-help" className="text-muted-foreground text-xs">
          The 12-digit number on your payment receipt (also called RRN or UPI
          Ref No.)
        </p>
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="appTxnId">
          App transaction ID{" "}
          <span className="text-muted-foreground font-normal">(optional)</span>
        </Label>
        <Input
          id="appTxnId"
          autoComplete="off"
          maxLength={64}
          value={appTxnId}
          onChange={(e) => setAppTxnId(e.target.value)}
          className="h-11"
        />
      </div>
      {error && (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      )}
      <Button type="submit" size="lg" className="h-11" disabled={pending}>
        {pending ? "Submitting…" : "I've paid, submit UTR"}
      </Button>
    </form>
  );
}
