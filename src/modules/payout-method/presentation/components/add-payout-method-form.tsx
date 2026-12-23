"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { addPayoutMethodAction } from "../actions";

type Kind = "BANK" | "UPI";

/** Bank account or UPI ID. The name is the user's own and can't be changed here (Q10). */
export function AddPayoutMethodForm({ holderName }: { holderName: string }) {
  const router = useRouter();
  const [kind, setKind] = useState<Kind>("BANK");
  const [accountNumber, setAccountNumber] = useState("");
  const [ifsc, setIfsc] = useState("");
  const [upiId, setUpiId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [pending, setPending] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setPending(true);
    setError(null);
    setDone(false);
    const result = await addPayoutMethodAction(
      kind === "BANK"
        ? { type: "BANK", accountNumber, ifsc }
        : { type: "UPI", upiId },
    );
    setPending(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    setAccountNumber("");
    setIfsc("");
    setUpiId("");
    setDone(true);
    router.refresh();
  }

  return (
    <form
      noValidate
      onSubmit={onSubmit}
      aria-labelledby="add-payout-title"
      className="flex flex-col gap-4 rounded-lg border p-4"
    >
      <div className="flex items-center justify-between gap-3">
        <h2 id="add-payout-title" className="font-semibold">
          Add an account
        </h2>
        <div
          role="radiogroup"
          aria-label="Account type"
          className="bg-muted flex rounded-lg p-0.5"
        >
          {(
            [
              ["BANK", "Bank"],
              ["UPI", "UPI"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={kind === value}
              onClick={() => {
                setKind(value);
                setError(null);
                setDone(false);
              }}
              className={cn(
                "rounded-md px-3 py-1 text-sm",
                kind === value
                  ? "bg-card text-foreground font-medium shadow-sm"
                  : "text-muted-foreground",
              )}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="bg-muted/50 rounded-lg p-3 text-sm">
        <p className="text-muted-foreground">Account holder</p>
        <p className="font-medium">{holderName}</p>
        <p className="text-muted-foreground mt-1 text-xs">
          Payouts only go to accounts in your own name.
        </p>
      </div>

      {kind === "BANK" ? (
        <>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="payout-account">Account number</Label>
            <Input
              id="payout-account"
              className="h-11"
              inputMode="numeric"
              autoComplete="off"
              value={accountNumber}
              onChange={(e) => setAccountNumber(e.target.value)}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="payout-ifsc">IFSC</Label>
            <Input
              id="payout-ifsc"
              className="h-11 uppercase"
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              placeholder="HDFC0001234"
              value={ifsc}
              onChange={(e) => setIfsc(e.target.value)}
            />
          </div>
        </>
      ) : (
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="payout-upi">UPI ID</Label>
          <Input
            id="payout-upi"
            className="h-11"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            placeholder="name@okaxis"
            value={upiId}
            onChange={(e) => setUpiId(e.target.value)}
          />
        </div>
      )}

      <p className="text-muted-foreground text-xs">
        For your safety, a new account can be used for selling 24 hours after
        you add it.
      </p>
      {error && (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      )}
      {done && (
        <p role="status" className="text-success text-sm">
          Account added. You can sell to it after 24 hours.
        </p>
      )}
      <Button type="submit" className="h-11" disabled={pending}>
        {pending ? "Adding…" : "Add account"}
      </Button>
    </form>
  );
}
