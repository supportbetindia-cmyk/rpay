"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Money, RpAmount } from "@/components/money";
import { parseRupees, rateToDecimal, rp, type Rate } from "@/core/money";
import { cn } from "@/lib/utils";
import { MAX_DEPOSIT_PAISE, MIN_DEPOSIT_PAISE } from "../../domain/limits";
import { priceForRp, rpForPaise } from "../../domain/pricing";
import { createDepositAction } from "../actions";

type Unit = "RP" | "INR";

/**
 * Live quote with the same pricing functions the server uses. It's only a preview:
 * the server recomputes everything from the database when the order is created.
 */
function quote(unit: Unit, text: string, buyRate: Rate) {
  try {
    if (unit === "RP") {
      if (!/^\d{1,12}$/.test(text.trim())) return null;
      const amount = rp(BigInt(text.trim()));
      return { rp: amount, paise: priceForRp(amount, buyRate) };
    }
    const amount = rpForPaise(parseRupees(text), buyRate);
    return { rp: amount, paise: priceForRp(amount, buyRate) };
  } catch {
    return null;
  }
}

export function BuyForm({ buyRate }: { buyRate: Rate }) {
  const router = useRouter();
  const [unit, setUnit] = useState<Unit>("RP");
  const [amount, setAmount] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const q = quote(unit, amount, buyRate);
  const outOfRange =
    q && (q.paise < MIN_DEPOSIT_PAISE || q.paise > MAX_DEPOSIT_PAISE);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setPending(true);
    setError(null);
    const result = await createDepositAction({ unit, amount });
    if (result.ok) {
      router.push(`/buy/${result.data.id}`);
      return;
    }
    setError(result.message);
    setPending(false);
  }

  return (
    <form noValidate onSubmit={onSubmit} className="flex flex-col gap-5">
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <Label htmlFor="amount">Amount</Label>
          <div
            role="radiogroup"
            aria-label="Enter amount in"
            className="bg-muted flex rounded-lg p-0.5"
          >
            {(["RP", "INR"] as const).map((u) => (
              <button
                key={u}
                type="button"
                role="radio"
                aria-checked={unit === u}
                onClick={() => {
                  setUnit(u);
                  setAmount("");
                  setError(null);
                }}
                className={cn(
                  "rounded-md px-3 py-1 text-xs font-medium transition-colors",
                  unit === u
                    ? "bg-card text-foreground"
                    : "text-muted-foreground",
                )}
              >
                {u === "RP" ? "RP" : "₹ INR"}
              </button>
            ))}
          </div>
        </div>
        <div className="relative">
          <Input
            id="amount"
            inputMode={unit === "RP" ? "numeric" : "decimal"}
            autoComplete="off"
            placeholder={unit === "RP" ? "500" : "500.00"}
            value={amount}
            onChange={(e) => {
              setAmount(e.target.value);
              setError(null);
            }}
            className="h-16 px-12 text-center text-3xl font-semibold tabular-nums md:text-3xl"
          />
          <span className="text-muted-foreground pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm">
            {unit === "RP" ? "RP" : "₹"}
          </span>
        </div>
        <p className="text-muted-foreground text-xs">
          <Money paise={MIN_DEPOSIT_PAISE} /> to{" "}
          <Money paise={MAX_DEPOSIT_PAISE} /> per order
        </p>
      </div>

      <dl className="bg-muted/50 flex flex-col gap-2 rounded-lg p-4 text-sm">
        <div className="flex justify-between">
          <dt className="text-muted-foreground">Rate</dt>
          <dd className="tabular-nums">₹{rateToDecimal(buyRate)} per RP</dd>
        </div>
        <div className="flex justify-between">
          <dt className="text-muted-foreground">You get</dt>
          <dd className="font-medium">{q ? <RpAmount rp={q.rp} /> : "—"}</dd>
        </div>
        <div className="flex justify-between">
          <dt className="text-muted-foreground">You pay</dt>
          <dd className={cn("font-medium", outOfRange && "text-destructive")}>
            {q ? <Money paise={q.paise} /> : "—"}
          </dd>
        </div>
      </dl>

      {error && (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      )}

      <Button type="submit" size="lg" className="h-11" disabled={pending || !q}>
        {pending ? "Creating order…" : "Continue to pay"}
      </Button>
    </form>
  );
}
