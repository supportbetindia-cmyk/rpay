import Link from "next/link";
import { hasRole, isRole, requireRole } from "@/modules/auth";
import {
  AdminDepositList,
  listForReview,
  type DepositStatus,
} from "@/modules/deposit";
import { cn } from "@/lib/utils";

const TABS: { status: DepositStatus; label: string }[] = [
  { status: "UNDER_REVIEW", label: "To review" },
  { status: "APPROVED", label: "Approved" },
  { status: "REJECTED", label: "Rejected" },
  { status: "AWAITING_PAYMENT", label: "Awaiting payment" },
];

// Reads the signed-in user's data on every request; there's no static version to show first.
export const instant = false;

export default async function AdminDepositsPage({
  searchParams,
}: PageProps<"/admin/deposits">) {
  const [admin, params] = await Promise.all([
    requireRole("SUPPORT"),
    searchParams,
  ]);
  const status =
    TABS.find((t) => t.status === params.status)?.status ?? "UNDER_REVIEW";
  const cursor = typeof params.cursor === "string" ? params.cursor : undefined;
  const role = admin.role ?? "USER";
  const canReview = isRole(role) && hasRole(role, "FINANCE");

  const { items, nextCursor } = await listForReview(status, cursor);

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Deposits</h1>
        <p className="text-muted-foreground text-sm">
          Match the amount, UTR and receiving UPI ID against the bank statement
          before approving.
        </p>
      </div>

      <nav
        aria-label="Deposit status"
        className="flex gap-1 overflow-x-auto border-b"
      >
        {TABS.map((t) => (
          <Link
            key={t.status}
            href={`/admin/deposits?status=${t.status}`}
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
          You can view deposits. Approving and rejecting needs the Finance role.
        </p>
      )}

      <AdminDepositList
        items={items}
        canReview={canReview}
        viewerId={admin.id}
      />

      {nextCursor && (
        <Link
          href={`/admin/deposits?status=${status}&cursor=${nextCursor}`}
          className="text-primary self-center text-sm font-medium hover:underline"
        >
          Next page
        </Link>
      )}
    </div>
  );
}
