import { Money } from "@/components/money";
import { StatusBadge } from "@/components/status-badge";
import { UpiQr } from "@/components/upi-qr";
import { upiPayUri } from "@/core/upi";
import { UpiRowActions } from "./upi-row-actions";

export type UpiListItem = {
  id: string;
  upiId: string;
  payeeName: string;
  dailyCapPaise: bigint;
  active: boolean;
  usedTodayPaise: bigint;
  openOrders: number;
};

/** Share of today's limit used, 0–100, for the bar only (display, not money math). */
const usedPercent = (a: UpiListItem) =>
  a.dailyCapPaise > 0n
    ? Math.min(100, Number((a.usedTodayPaise * 100n) / a.dailyCapPaise))
    : 0;

export function UpiAccountList({
  items,
  canManage,
}: {
  items: UpiListItem[];
  canManage: boolean;
}) {
  return (
    <ul className="divide-y rounded-lg border">
      {items.map((a) => (
        <li key={a.id} className="flex flex-col gap-3 p-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="font-medium break-all">{a.upiId}</p>
              <p className="text-muted-foreground text-sm">{a.payeeName}</p>
            </div>
            <StatusBadge status={a.active ? "ACTIVE" : "INACTIVE"} />
          </div>

          <div className="flex flex-col gap-1.5">
            <div
              role="progressbar"
              aria-label={`Used today: ${usedPercent(a)}% of the daily limit`}
              aria-valuenow={usedPercent(a)}
              aria-valuemin={0}
              aria-valuemax={100}
              className="bg-muted h-1.5 overflow-hidden rounded-full"
            >
              <div
                className="bg-primary h-full"
                style={{ width: `${usedPercent(a)}%` }}
              />
            </div>
            <p className="text-muted-foreground text-xs">
              <Money paise={a.usedTodayPaise} /> of{" "}
              <Money paise={a.dailyCapPaise} /> used today ·{" "}
              <span className="tabular-nums">{a.openOrders}</span> open{" "}
              {a.openOrders === 1 ? "order" : "orders"}
            </p>
          </div>

          {canManage && (
            <UpiRowActions
              id={a.id}
              upiId={a.upiId}
              payeeName={a.payeeName}
              active={a.active}
              openOrders={a.openOrders}
            />
          )}

          <details className="text-sm">
            <summary className="text-primary w-fit cursor-pointer font-medium">
              Show test QR
            </summary>
            <div className="mt-3 flex flex-col items-start gap-2">
              <UpiQr
                uri={upiPayUri({ upiId: a.upiId, payeeName: a.payeeName })}
                label={`Test QR code for ${a.upiId}`}
              />
              <p className="text-muted-foreground">
                Scan with your UPI app to check the name it shows. Don&apos;t
                pay.
              </p>
            </div>
          </details>
        </li>
      ))}
    </ul>
  );
}
