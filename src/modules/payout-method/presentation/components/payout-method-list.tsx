import { DateTime } from "@/components/date-time";
import { maskAccount } from "../../domain/payout";
import { RemovePayoutButton } from "./remove-payout-button";

type Item = {
  id: string;
  type: "BANK" | "UPI";
  holderName: string;
  accountLast4: string | null;
  ifsc: string | null;
  upiId: string | null;
  usableAfter: Date;
};

export function payoutLabel(
  m: Pick<Item, "type" | "accountLast4" | "ifsc" | "upiId">,
) {
  return m.type === "BANK"
    ? `${m.ifsc?.slice(0, 4) ?? "Bank"} ${maskAccount(m.accountLast4 ?? "")}`
    : (m.upiId ?? "UPI");
}

export function PayoutMethodList({ items, now }: { items: Item[]; now: Date }) {
  if (items.length === 0)
    return (
      <p className="text-muted-foreground rounded-lg border border-dashed px-4 py-8 text-center text-sm">
        No accounts yet. Add one to start selling.
      </p>
    );

  return (
    <ul className="flex flex-col gap-3">
      {items.map((m) => {
        const label = payoutLabel(m);
        const cooling = m.usableAfter > now;
        return (
          <li
            key={m.id}
            className="flex items-start justify-between gap-3 rounded-lg border p-4"
          >
            <div className="min-w-0">
              <p className="font-medium break-all">{label}</p>
              <p className="text-muted-foreground text-sm">
                {m.type === "BANK" ? `${m.ifsc} · ` : "UPI · "}
                {m.holderName}
              </p>
              <p className="mt-1 text-xs">
                {cooling ? (
                  <span className="text-muted-foreground">
                    Ready to use from <DateTime value={m.usableAfter} />
                  </span>
                ) : (
                  <span className="text-success">Ready to use</span>
                )}
              </p>
            </div>
            <RemovePayoutButton id={m.id} label={label} />
          </li>
        );
      })}
    </ul>
  );
}
