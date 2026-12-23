import { ROLES, type Role } from "@/core/roles";

const rank = (r: Role) => ROLES.indexOf(r);

/**
 * Admin spec P3: you manage only people strictly below you and grant only roles strictly below
 * yours. So ADMIN manages USER/SUPPORT/FINANCE; SUPER_ADMIN also ADMIN; nobody touches
 * SUPER_ADMIN. "Never yourself" is checked by the caller (it needs the ids).
 */
export function canManage(actor: Role, target: Role, newRole?: Role): boolean {
  return (
    rank(target) < rank(actor) &&
    (newRole === undefined || rank(newRole) < rank(actor))
  );
}

/** The roles an actor may hand out: everything strictly below them. */
export function assignableRoles(actor: Role): Role[] {
  return ROLES.filter((r) => rank(r) < rank(actor));
}
