// Public API of the audit module. Insert-only writes; a read-only list for the admin viewer.
import { db } from "@/lib/db";
import { makeAuditQueries } from "./infrastructure/prisma-audit-queries";

export { record } from "./infrastructure/prisma-audit";
export type { AuditEntry } from "./infrastructure/prisma-audit";

export const { listAuditLog } = makeAuditQueries(db);
export {
  AUDIT_AREAS,
  isAuditArea,
} from "./infrastructure/prisma-audit-queries";
export type { AuditArea } from "./infrastructure/prisma-audit-queries";
export { actionLabel, changeLines } from "./presentation/change-lines";
