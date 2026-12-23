"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ActionError, type ActionFailure } from "@/components/action-error";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { rateFromDecimal, rateToDecimal, type Rate } from "@/core/money";
import { setRateAction } from "../actions";

/** "+5.0%" / "−2.5%" / "no change", from exact bigints (rounded toward zero to 0.1%). */
function change(from: Rate, to: Rate): string {
  if (from === to) return "no change";
  const tenths = ((to - from) * 1000n) / from;
  const abs = tenths < 0n ? -tenths : tenths;
  return `${to > from ? "+" : "−"}${abs / 10n}.${abs % 10n}%`;
}

function parse(text: string): Rate | null {
  try {
    return rateFromDecimal(text.trim());
  } catch {
    return null;
  }
}

/** Two steps: type the rates, then confirm the old → new change. The server checks everything again. */
export function RateForm({ buy, sell }: { buy: Rate; sell: Rate }) {
  const router = useRouter();
  const [fields, setFields] = useState({
    buy: rateToDecimal(buy),
    sell: rateToDecimal(sell),
  });
  const [review, setReview] = useState<{ buy: Rate; sell: Rate } | null>(null);
  const [error, setError] = useState<ActionFailure | null>(null);
  const [pending, setPending] = useState(false);

  function onReview(e: React.FormEvent) {
    e.preventDefault();
    const next = { buy: parse(fields.buy), sell: parse(fields.sell) };
    if (!next.buy || !next.sell)
      return setError({
        code: "VALIDATION",
        message: "Use a number above 0 with up to 4 decimals, like 1.0500",
      });
    if (next.sell > next.buy)
      return setError({
        code: "VALIDATION",
        message: "Sell rate can't be higher than the buy rate",
      });
    if (next.buy === buy && next.sell === sell)
      return setError({ code: "VALIDATION", message: "Nothing changed" });
    setError(null);
    setReview({ buy: next.buy, sell: next.sell });
  }

  async function onSave() {
    if (!review) return;
    setPending(true);
    setError(null);
    const result = await setRateAction({
      buyRate: rateToDecimal(review.buy),
      sellRate: rateToDecimal(review.sell),
    });
    setPending(false);
    if (result.ok) {
      setReview(null);
      router.refresh();
    } else setError(result);
  }

  if (review)
    return (
      <div className="flex flex-col gap-3">
        <p className="text-sm font-medium">Check and confirm</p>
        <dl className="bg-muted/50 flex flex-col gap-1.5 rounded-lg p-3 text-sm">
          {(["buy", "sell"] as const).map((k) => (
            <div key={k} className="flex justify-between gap-4">
              <dt className="text-muted-foreground">
                {k === "buy" ? "Buy rate" : "Sell rate"}
              </dt>
              <dd className="text-right tabular-nums">
                ₹{rateToDecimal(k === "buy" ? buy : sell)} → ₹
                {rateToDecimal(review[k])}{" "}
                <span className="text-muted-foreground">
                  ({change(k === "buy" ? buy : sell, review[k])})
                </span>
              </dd>
            </div>
          ))}
        </dl>
        <p className="text-muted-foreground text-sm">
          New buys and sells use these rates. Open ones keep their rate.
        </p>
        <ActionError error={error} />
        <div className="flex gap-2">
          <Button
            variant="ghost"
            className="h-11 flex-1"
            onClick={() => (setReview(null), setError(null))}
          >
            Back
          </Button>
          <Button className="h-11 flex-1" disabled={pending} onClick={onSave}>
            {pending ? "Saving…" : "Save rates"}
          </Button>
        </div>
      </div>
    );

  return (
    <form noValidate onSubmit={onReview} className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-3">
        {(["buy", "sell"] as const).map((k) => (
          <div key={k} className="flex flex-col gap-1.5">
            <Label htmlFor={`rate-${k}`}>
              {k === "buy" ? "Buy rate (₹ per RP)" : "Sell rate (₹ per RP)"}
            </Label>
            <Input
              id={`rate-${k}`}
              inputMode="decimal"
              autoComplete="off"
              className="h-11 tabular-nums"
              value={fields[k]}
              onChange={(e) =>
                setFields((f) => ({ ...f, [k]: e.target.value }))
              }
            />
          </div>
        ))}
      </div>
      <ActionError error={error} />
      <Button type="submit" className="h-11">
        Review change
      </Button>
    </form>
  );
}
