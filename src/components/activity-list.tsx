import Link from "next/link";
import { DateTime } from "@/components/date-time";
import { Money, RpAmount } from "@/components/money";
import { StatusBadge } from "@/components/status-badge";

export type Activity = {
  key: string;
  kind: "buy" | "sell";
  /** Omitted on admin screens: the buy/sell pages open only for their owner. */
  href?: string;
  rp: bigint;
  paise: bigint;
  status: string;
  at: Date;
};

const ROW = "flex items-center justify-between gap-3 px-4 py-3";

/** Buys and sells in one list, newest first (Home, History, admin user page). */
export function ActivityList({ items }: { items: Activity[] }) {
  return (
    <ul className="bg-card divide-y rounded-lg border">
      {items.map((a) => {
        const body = (
          <>
            <div className="min-w-0">
              <p className="text-sm font-medium">
                {a.kind === "buy" ? "Bought" : "Sold"} <RpAmount rp={a.rp} />
              </p>
              <p className="text-muted-foreground text-xs">
                <Money paise={a.paise} /> · <DateTime value={a.at} />
              </p>
            </div>
            <StatusBadge status={a.status} />
          </>
        );
        return (
          <li key={a.key}>
            {a.href ? (
              <Link
                href={a.href}
                className={`${ROW} hover:bg-muted/50 transition-colors`}
              >
                {body}
              </Link>
            ) : (
              <div className={ROW}>{body}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
