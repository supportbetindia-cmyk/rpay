// Public API of the user module: admin user management (and, in phase 7, contact change).
// The actions are wired in composition.ts and reached through the server actions.
import { db } from "@/lib/db";
import { makeUserQueries } from "./infrastructure/prisma-user-queries";

export const { listUsers, getUser, countUsers } = makeUserQueries(db);
export type { UserListFilter } from "./infrastructure/prisma-user-queries";
export { assignableRoles, canManage } from "./domain/rank";

export { UserActions } from "./presentation/components/user-actions";
