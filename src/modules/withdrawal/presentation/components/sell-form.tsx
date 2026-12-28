"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { DateTime } from "@/components/date-time";
import { Money, RpAmount } from "@/components/money";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { rateToDecimal, rp, type Rate } from "@/core/money";
import { cn } from "@/lib/utils";
import { MAX_SELL_PAISE, MIN_SELL_RP } from "../../domain/limits";
import { payoutFor } from "../../domain/pricing";
import { createWithdrawalAction } from "../actions";

type Method = { id: string; label: string; detail: string; usableAfter: Date };

/**
 * Two steps: enter the amount and pick an account, then confirm the summary.
 * The quote uses the server's own pricing function; the server recomputes it on submit (W1).
 */
export function SellForm({
  sellRate,
  availableRp,
  methods,
  now,
}: {
  sellRate: Rate;
  availableRp: bigint;
  methods: Method[];
  now: Date;
}) {
  const router = useRouter();
  const usable = methods.filter((m) => m.usableAfter <= now);
  const [amount, setAmount] = useState("");
  const [methodId, setMethodId] = useState(usable[0]?.id ?? "");
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const text = amount.trim();
  const amountRp = /^\d{1,12}$/.test(text) ? rp(BigInt(text)) : null;
  const payout = amountRp !== null ? payoutFor(amountRp, sellRate) : null;
  const problem =
    amountRp === null
      ? null
      : amountRp < MIN_SELL_RP
        ? "Below the minimum"
        : amountRp > availableRp
          ? "More than your available balance"
          : payout !== null && payout > MAX_SELL_PAISE
            ? "Above the per-sell maximum"
            : null;
  const method = methods.find((m) => m.id === methodId);
  const ready = amountRp !== null && !problem && !!method;

  async function submit() {
    setPending(true);
    setError(null);
    const result = await createWithdrawalAction({
      rp: text,
      payoutMethodId: methodId,
    });
    if (result.ok) {
      router.push(`/sell/${result.data.id}`);
      return;
    }
    setError(result.message);
    setConfirming(false);
    setPending(false);
  }

  if (confirming && ready && payout !== null) {
    return (
      <div className="flex flex-col gap-5">
        <h2 className="text-lg font-semibold">Check and confirm</h2>
        <dl className="flex flex-col gap-2 rounded-lg border p-4 text-sm">
          <Row label="You sell">
            <RpAmount rp={amountRp} className="font-medium" />
          </Row>
          <Row label="You receive">
            <Money paise={payout} className="text-base font-semibold" />
          </Row>
          <Row label="Paid to">
            <span className="break-all">{method.label}</span>
          </Row>
          <Row label="Rate">
            <span className="tabular-nums">
              ₹{rateToDecimal(sellRate)} per RP
            </span>
          </Row>
        </dl>
        <p className="text-muted-foreground text-sm">
          Your RP is held until an admin sends the money, usually within 24
          hours. You can cancel until an admin picks it up.
        </p>
        {error && (
          <p role="alert" className="text-destructive text-sm">
            {error}
          </p>
        )}
        <div className="flex flex-col gap-2">
          <Button
            size="lg"
            className="h-11"
            disabled={pending}
            onClick={submit}
          >
            {pending ? "Placing sell…" : "Confirm sell"}
          </Button>
          <Button
            variant="ghost"
            className="h-10"
            disabled={pending}
            onClick={() => setConfirming(false)}
          >
            Back
          </Button>
        </div>
      </div>
    );
  }

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (ready) setConfirming(true);
      }}
      className="flex flex-col gap-5"
    >
      <div className="flex flex-col gap-2">
        <div className="flex items-baseline justify-between">
          <Label htmlFor="sell-amount">Amount to sell</Label>
          <button
            type="button"
            className="text-primary text-xs font-medium"
            onClick={() => {
              setAmount(availableRp.toString());
              setError(null);
            }}
          >
            Max <RpAmount rp={availableRp} />
          </button>
        </div>
        <div className="relative">
          <Input
            id="sell-amount"
            inputMode="numeric"
            autoComplete="off"
            placeholder="500"
            value={amount}
            onChange={(e) => {
              setAmount(e.target.value);
              setError(null);
            }}
            aria-invalid={!!problem}
            className="h-16 px-12 text-center text-3xl font-semibold tabular-nums md:text-3xl"
          />
          <span className="text-muted-foreground pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm">
            RP
          </span>
        </div>
        <p
          className={cn(
            "text-xs",
            problem ? "text-destructive" : "text-muted-foreground",
          )}
        >
          {problem ?? (
            <>
              Minimum <RpAmount rp={MIN_SELL_RP} />, up to{" "}
              <Money paise={MAX_SELL_PAISE} /> per sell
            </>
          )}
        </p>
      </div>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-medium">Send money to</legend>
        {methods.length === 0 && (
          <p className="text-muted-foreground rounded-lg border border-dashed p-4 text-sm">
            Add a bank account or UPI ID to receive money.
          </p>
        )}
        {methods.map((m) => {
          const cooling = m.usableAfter > now;
          return (
            <label
              key={m.id}
              className={cn(
                "flex items-start gap-3 rounded-lg border p-3 text-sm",
                cooling ? "opacity-60" : "cursor-pointer",
                methodId === m.id && "border-primary",
              )}
            >
              <input
                type="radio"
                name="payout-method"
                value={m.id}
                checked={methodId === m.id}
                disabled={cooling}
                onChange={() => setMethodId(m.id)}
                className="accent-primary mt-0.5"
              />
              <span className="min-w-0">
                <span className="block font-medium break-all">{m.label}</span>
                <span className="text-muted-foreground block text-xs">
                  {cooling ? (
                    <>
                      Ready from <DateTime value={m.usableAfter} />
                    </>
                  ) : (
                    m.detail
                  )}
                </span>
              </span>
            </label>
          );
        })}
        <Link
          href="/payout-methods"
          className="text-primary text-sm font-medium hover:underline"
        >
          + Add an account
        </Link>
      </fieldset>

      <dl className="bg-muted/50 flex flex-col gap-2 rounded-lg p-4 text-sm">
        <Row label="Rate">
          <span className="tabular-nums">
            ₹{rateToDecimal(sellRate)} per RP
          </span>
        </Row>
        <Row label="You receive">
          <span className="font-medium">
            {payout !== null && !problem ? <Money paise={payout} /> : "—"}
          </span>
        </Row>
      </dl>

      {error && (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      )}

      <Button type="submit" size="lg" className="h-11" disabled={!ready}>
        Review sell
      </Button>
    </form>
  );
}

function Row({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-4">
      <dt className="text-muted-foreground shrink-0">{label}</dt>
      <dd className="text-right">{children}</dd>
    </div>
  );
}
