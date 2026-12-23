// Roles and their rank. Shared kernel: auth checks them, the user module manages them.
// Order is the rank: each role includes every role before it.
export const ROLES = [
  "USER",
  "SUPPORT",
  "FINANCE",
  "ADMIN",
  "SUPER_ADMIN",
] as const;
export type Role = (typeof ROLES)[number];

export function hasRole(actual: Role, required: Role): boolean {
  return ROLES.indexOf(actual) >= ROLES.indexOf(required);
}

export function isRole(value: string): value is Role {
  return (ROLES as readonly string[]).includes(value);
}

const LABEL: Record<Role, string> = {
  USER: "Member",
  SUPPORT: "Support",
  FINANCE: "Finance",
  ADMIN: "Admin",
  SUPER_ADMIN: "Super admin",
};

/** What people see. A missing role (null) reads as USER; an unknown string is shown as is. */
export function roleLabel(role: string | null | undefined): string {
  const r = role ?? "USER";
  return isRole(r) ? LABEL[r] : r;
}
