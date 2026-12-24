import { cn } from "@/lib/utils";

type Tone = "pending" | "review" | "done" | "failed" | "closed";

const STATUS: Record<string, { label: string; tone: Tone }> = {
  AWAITING_PAYMENT: { label: "Awaiting payment", tone: "pending" },
  UNDER_REVIEW: { label: "Under review", tone: "review" },
  APPROVED: { label: "Approved", tone: "done" },
  REJECTED: { label: "Rejected", tone: "failed" },
  EXPIRED: { label: "Expired", tone: "closed" },
  CANCELLED: { label: "Cancelled", tone: "closed" },
  // Withdrawals (sells); REJECTED and CANCELLED above are shared
  PENDING: { label: "Waiting", tone: "pending" },
  PROCESSING: { label: "Processing", tone: "review" },
  PAID: { label: "Paid", tone: "done" },
  // Receiving UPI IDs (admin)
  ACTIVE: { label: "On", tone: "done" },
  INACTIVE: { label: "Off", tone: "closed" },
  // Buying / selling switches (admin settings); "on" reuses ACTIVE
  PAUSED: { label: "Paused", tone: "review" },
  // Users (admin)
  SUSPENDED: { label: "Suspended", tone: "failed" },
};

const TONE: Record<Tone, string> = {
  pending: "bg-primary/10 text-primary",
  review: "bg-warning/20 text-foreground",
  done: "bg-success/15 text-success",
  failed: "bg-destructive/10 text-destructive",
  closed: "bg-muted text-muted-foreground",
};

/** "UNDER_REVIEW" → "Under review". For plain text (the audit log); badges use StatusBadge. */
export const statusLabel = (status: string) => STATUS[status]?.label ?? status;

/** Every status on screen goes through this (CLAUDE.md UI rules). */
export function StatusBadge({
  status,
  className,
}: {
  status: string;
  className?: string;
}) {
  const s = STATUS[status] ?? { label: status, tone: "closed" as const };
  return (
    <span
      className={cn(
        "inline-flex h-6 items-center rounded-full px-2.5 text-xs font-medium whitespace-nowrap",
        TONE[s.tone],
        className,
      )}
    >
      {s.label}
    </span>
  );
}
