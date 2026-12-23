import Link from "next/link";
import { hasRole, isRole, requireRole } from "@/modules/auth";
import {
  AdminWithdrawalList,
  listWithdrawalsForReview,
  type WithdrawalStatus,
} from "@/modules/withdrawal";
import { cn } from "@/lib/utils";

const TABS: { status: WithdrawalStatus; label: string }[] = [
  { status: "PENDING", label: "Waiting" },
  { status: "PROCESSING", label: "Processing" },
  { status: "PAID", label: "Paid" },
  { status: "REJECTED", label: "Rejected" },
  { status: "CANCELLED", label: "Cancelled" },
];

// Reads the signed-in user's data on every request; there's no static version to show first.
export const instant = false;

export default async function AdminWithdrawalsPage({
  searchParams,
}: PageProps<"/admin/withdrawals">) {
  const [admin, params] = await Promise.all([
    requireRole("SUPPORT"),
    searchParams,
  ]);
  const status =
    TABS.find((t) => t.status === params.status)?.status ?? "PENDING";
  const cursor = typeof params.cursor === "string" ? params.cursor : undefined;
  const role = admin.role ?? "USER";
  const canReview = isRole(role) && hasRole(role, "FINANCE");

  const { items, nextCursor } = await listWithdrawalsForReview(status, cursor);

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Sells</h1>
        <p className="text-muted-foreground text-sm">
          Pick a sell up, send the exact amount from the business account, then
          mark it paid with the bank&apos;s reference. Oldest first.
        </p>
      </div>

      <nav
        aria-label="Sell status"
        className="flex gap-1 overflow-x-auto border-b"
      >
        {TABS.map((t) => (
          <Link
            key={t.status}
            href={`/admin/withdrawals?status=${t.status}`}
            aria-current={t.status === status ? "page" : undefined}
            className={cn(
              "-mb-px border-b-2 px-3 py-2 text-sm whitespace-nowrap",
              t.status === status
                ? "border-primary text-foreground font-medium"
                : "text-muted-foreground border-transparent",
            )}
          >
            {t.label}
          </Link>
        ))}
      </nav>

      {!canReview && (
        <p className="bg-muted rounded-lg p-3 text-sm">
          You can view sells. Paying them out needs the Finance role.
        </p>
      )}

      <AdminWithdrawalList
        items={items}
        canReview={canReview}
        canOverride={isRole(role) && hasRole(role, "ADMIN")}
        viewerId={admin.id}
      />

      {nextCursor && (
        <Link
          href={`/admin/withdrawals?status=${status}&cursor=${nextCursor}`}
          className="text-primary self-center text-sm font-medium hover:underline"
        >
          Next page
        </Link>
      )}
    </div>
  );
}
