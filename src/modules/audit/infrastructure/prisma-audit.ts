import type { Tx } from "@/core/unit-of-work";
import type { Prisma } from "@/generated/prisma/client";
import { prismaTx } from "@/lib/unit-of-work";

export type AuditEntry = {
  actorId: string | null;
  action: string; // "deposit.approve", "deposit.reject", …
  entityType: string;
  entityId: string;
  before?: Record<string, unknown>;
  after?: Record<string, unknown>;
  ip?: string | null;
  userAgent?: string | null;
};


export async function record(tx: Tx, entry: AuditEntry): Promise<void> {
  await prismaTx(tx).auditLog.create({
    data: {
      ...entry,
      before: toJson(entry.before),
      after: toJson(entry.after),
    },
  });
}

// JSON can't hold bigint (RP, paise). Store money as exact decimal strings, never numbers.
function toJson(value: Record<string, unknown> | undefined) {
  if (value === undefined) return undefined;
  return JSON.parse(
    JSON.stringify(value, (_key, v: unknown) =>
      typeof v === "bigint" ? v.toString() : v,
    ),
  ) as Prisma.InputJsonObject;
}
