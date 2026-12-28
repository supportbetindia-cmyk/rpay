import { statusLabel } from "@/components/status-badge";
import { formatInr, formatRp } from "@/core/money";
import { roleLabel } from "@/core/roles";

const ACTIONS: Record<string, string> = {
  "deposit.approve": "Approved a buy",
  "deposit.reject": "Rejected a buy",
  "withdrawal.claim": "Picked up a sell",
  "withdrawal.approve": "Gave second approval to a sell",
  "withdrawal.paid": "Marked a sell paid",
  "withdrawal.reject": "Rejected a sell",
  "withdrawal.release": "Handed back a sell",
  "upi.add": "Added a UPI ID",
  "upi.enable": "Switched a UPI ID on",
  "upi.disable": "Switched a UPI ID off",
  "upi.cap": "Changed a UPI ID's daily limit",
  "upi.rename": "Renamed a UPI ID's payee",
  "upi.remove": "Removed a UPI ID",
  "upi.restore": "Restored a UPI ID",
  "rate.set": "Changed the rates",
  "setting.buying_paused": "Switched buying",
  "setting.selling_paused": "Switched selling",
  "user.suspend": "Suspended a user",
  "user.unsuspend": "Unsuspended a user",
  "user.role": "Changed a role",
};

/** "deposit.approve" → "Approved a buy". Unknown actions show as stored. */
export const actionLabel = (action: string) => ACTIONS[action] ?? action;

const LABELS: Record<string, string> = {
  inrPaise: "amount",
  rpAmount: "RP",
  dailyCapPaise: "daily limit",
  buy: "buy rate",
  sell: "sell rate",
  utr: "UTR",
  payoutRef: "payout reference",
  rejectReason: "reason",
  banReason: "reason",
  banned: "suspended",
  active: "on",
  upiId: "UPI ID",
  payeeName: "payee name",
  claimedById: "picked up by",
  approvedById: "approved by",
};

// Money is stored as exact digit strings (see prisma-audit.ts); never parse it through Number.
const isDigits = (v: unknown): v is string =>
  typeof v === "string" && /^-?\d+$/.test(v);

function show(key: string, v: unknown): string {
  if (v === null || v === undefined || v === "") return "—";
  if (key.endsWith("Paise") && isDigits(v)) return formatInr(BigInt(v));
  if (key === "rpAmount" && isDigits(v)) return formatRp(BigInt(v));
  if (key === "status" && typeof v === "string") return statusLabel(v);
  if (key === "role" && typeof v === "string") return roleLabel(v);
  if (typeof v === "boolean") return v ? "yes" : "no";
  if (typeof v === "string") return v;
  return JSON.stringify(v);
}

const asObject = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : {};

export type ChangeLine = { label: string; from?: string; to: string };

/**
 * before/after JSON → readable lines. A changed key → "from → to"; unchanged or only in after →
 * just the value; only in before → value → "—". Order: before's keys, then after-only keys.
 */
export function changeLines(before: unknown, after: unknown): ChangeLine[] {
  const b = asObject(before);
  const a = asObject(after);
  const keys = [...new Set([...Object.keys(b), ...Object.keys(a)])];
  return keys.map((key) => {
    const to = show(key, a[key]);
    const from = key in b ? show(key, b[key]) : undefined;
    // Unchanged values (the sell rate when only buy moved) read as plain context, no arrow.
    return {
      label: LABELS[key] ?? key,
      ...(from !== undefined && from !== to && { from }),
      to,
    };
  });
}
