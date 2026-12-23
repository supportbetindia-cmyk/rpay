import { describe, expect, it } from "vitest";
import { ROLES, hasRole, isRole, roleLabel } from "./roles";

describe("hasRole", () => {
  // All 25 pairs: allowed exactly when actual ranks at or above required.
  ROLES.forEach((actual, i) => {
    ROLES.forEach((required, j) => {
      it(`${actual} vs ${required} → ${i >= j}`, () => {
        expect(hasRole(actual, required)).toBe(i >= j);
      });
    });
  });
});

describe("isRole", () => {
  it.each([
    ["ADMIN", true],
    ["admin", false], // case-sensitive on purpose
    ["", false],
    ["OWNER", false],
  ])("%s → %s", (value, expected) => {
    expect(isRole(value)).toBe(expected);
  });
});

describe("roleLabel", () => {
  it.each([
    ["USER", "Member"],
    [null, "Member"],
    [undefined, "Member"],
    ["SUPER_ADMIN", "Super admin"],
    ["OWNER", "OWNER"],
  ])("%s → %s", (role, label) => expect(roleLabel(role)).toBe(label));
});
