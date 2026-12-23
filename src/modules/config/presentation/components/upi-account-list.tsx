import { Money } from "@/components/money";
import { StatusBadge } from "@/components/status-badge";
import { UpiQr } from "@/components/upi-qr";
import { upiPayUri } from "@/core/upi";
import { UpiRowActions } from "./upi-row-actions";

type Item = {
  id: string;
  upiId: string;
  payeeName: string;
  dailyCapPaise: bigint;
  active: boolean;
  usedTodayPaise: bigint;
  openOrders: number;
};

export function UpiAccountList({
  items,
  canManage,
}: {
  items: Item[];
  canManage: boolean;
}) {
  if (items.length === 0)
    return (
      <p className="text-muted-foreground rounded-lg border p-6 text-center text-sm">
        No UPI IDs yet. Buyers can&apos;t place orders until one is added and
        on.
      </p>
    );

  return (
    <ul className="flex flex-col gap-3">
      {items.map((a) => (
        <li key={a.id} className="flex flex-col gap-3 rounded-lg border p-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="font-medium break-all">{a.upiId}</p>
              <p className="text-muted-foreground text-sm">{a.payeeName}</p>
            </div>
            <StatusBadge status={a.active ? "ACTIVE" : "INACTIVE"} />
          </div>
          <dl className="grid grid-cols-2 gap-2 text-sm">
            <div>
              <dt className="text-muted-foreground">Used today</dt>
              <dd>
                <Money paise={a.usedTodayPaise} /> of{" "}
                <Money paise={a.dailyCapPaise} />
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Open orders</dt>
              <dd className="tabular-nums">{a.openOrders}</dd>
            </div>
          </dl>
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
          {canManage && (
            <UpiRowActions
              id={a.id}
              upiId={a.upiId}
              active={a.active}
              openOrders={a.openOrders}
            />
          )}
        </li>
      ))}
    </ul>
  );
}
