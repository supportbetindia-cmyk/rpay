// Public API of the audit module. Insert-only; the viewer arrives in phase 6.
export { record } from "./infrastructure/prisma-audit";
export type { AuditEntry } from "./infrastructure/prisma-audit";
