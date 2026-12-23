import { describe, expect, it } from "vitest";
import { ROLES, type Role } from "@/core/roles";
import { assignableRoles, canManage } from "./rank";

// Written out by hand (not derived from ROLES' order) so the test can disagree with the code.
const BELOW: Record<Role, Role[]> = {
  USER: [],
  SUPPORT: ["USER"],
  FINANCE: ["USER", "SUPPORT"],
  ADMIN: ["USER", "SUPPORT", "FINANCE"],
  SUPER_ADMIN: ["USER", "SUPPORT", "FINANCE", "ADMIN"],
};

describe("canManage: all 125 actor × target × new-role cases", () => {
  for (const actor of ROLES)
    for (const target of ROLES)
      for (const next of ROLES) {
        const expected =
          BELOW[actor].includes(target) && BELOW[actor].includes(next);
        it(`${actor} sets ${target} → ${next}: ${expected}`, () => {
          expect(canManage(actor, target, next)).toBe(expected);
        });
      }
});

describe("canManage without a new role (suspend / unsuspend)", () => {
  for (const actor of ROLES)
    for (const target of ROLES)
      it(`${actor} → ${target}: ${BELOW[actor].includes(target)}`, () => {
        expect(canManage(actor, target)).toBe(BELOW[actor].includes(target));
      });
});

describe("assignableRoles", () => {
  it.each(ROLES)("%s", (actor) => {
    expect(assignableRoles(actor)).toEqual(BELOW[actor]);
  });
});
