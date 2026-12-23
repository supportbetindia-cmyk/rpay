import Link from "next/link";
import { ActivityList } from "@/components/activity-list";
import { requireUser } from "@/modules/auth";
import { cn } from "@/lib/utils";
import { recentActivity } from "../activity";

const TABS = [
  { type: undefined, label: "All" },
  { type: "buy", label: "Buys" },
  { type: "sell", label: "Sells" },
] as const;

// Reads the signed-in user's data on every request; there's no static version to show first.
export const instant = false;

export default async function HistoryPage({
  searchParams,
}: PageProps<"/history">) {
  const [user, params] = await Promise.all([requireUser(), searchParams]);
  const type =
    params.type === "buy" || params.type === "sell" ? params.type : undefined;
  const items = await recentActivity(user.id, 50, type);

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-5">
      <h1 className="text-2xl font-semibold tracking-tight">History</h1>

      <nav aria-label="Filter" className="flex gap-1 border-b">
        {TABS.map((t) => (
          <Link
            key={t.label}
            href={t.type ? `/history?type=${t.type}` : "/history"}
            aria-current={t.type === type ? "page" : undefined}
            className={cn(
              "-mb-px border-b-2 px-3 py-2 text-sm",
              t.type === type
                ? "border-primary text-foreground font-medium"
                : "text-muted-foreground border-transparent",
            )}
          >
            {t.label}
          </Link>
        ))}
      </nav>

      {items.length ? (
        <ActivityList items={items} />
      ) : (
        <p className="text-muted-foreground rounded-lg border border-dashed px-4 py-10 text-center text-sm">
          {type === "sell"
            ? "Your sells will show up here."
            : type === "buy"
              ? "Your purchases will show up here."
              : "Your buys and sells will show up here."}
        </p>
      )}
      {items.length === 50 && (
        <p className="text-muted-foreground text-center text-xs">
          Showing your latest 50.
        </p>
      )}
    </div>
  );
}
