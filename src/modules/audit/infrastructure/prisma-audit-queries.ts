import type { PrismaClient } from "@/generated/prisma/client";

/** The entity types record() is called with today. */
export const AUDIT_AREAS = [
  "deposit",
  "withdrawal",
  "user",
  "upi_account",
  "rate",
  "app_setting",
] as const;
export type AuditArea = (typeof AUDIT_AREAS)[number];
export const isAuditArea = (v: string): v is AuditArea =>
  (AUDIT_AREAS as readonly string[]).includes(v);

export type AuditFilter = {
  entityType?: AuditArea;
  entityId?: string;
  actorId?: string;
  cursor?: string;
};

const PAGE = 50;

/** Read-only view for the admin audit page. record() is the only write. */
export function makeAuditQueries(client: PrismaClient) {
  return {
    /** Newest first, 50 a page. `cursor` = the last row id of the previous page. */
    async listAuditLog({
      entityType,
      entityId,
      actorId,
      cursor,
    }: AuditFilter = {}) {
      // ponytail: no createdAt-only index; the unfiltered list scans. Add @@index([createdAt]) once the log is large.
      const rows = await client.auditLog.findMany({
        where: { entityType, entityId, actorId }, // undefined = no filter
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: PAGE + 1,
        ...(cursor && { cursor: { id: cursor }, skip: 1 }),
        include: { actor: { select: { name: true } } },
      });
      const items = rows.slice(0, PAGE);
      return {
        items,
        nextCursor: rows.length > PAGE ? (items.at(-1)?.id ?? null) : null,
      };
    },
  };
}
