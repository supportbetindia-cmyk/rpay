import { formatInr, formatRp } from "@/core/money";
import { cn } from "@/lib/utils";

/** Every rupee amount on screen goes through this (CLAUDE.md UI rules). */
export function Money({
  paise,
  className,
}: {
  paise: bigint;
  className?: string;
}) {
  return (
    <span className={cn("tabular-nums", className)}>{formatInr(paise)}</span>
  );
}

/** Every RP amount on screen goes through this. */
export function RpAmount({
  rp,
  className,
}: {
  rp: bigint;
  className?: string;
}) {
  return <span className={cn("tabular-nums", className)}>{formatRp(rp)}</span>;
}
