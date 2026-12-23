import { describe, expect, it } from "vitest";
import { accountState } from "./account";

const active = {
  name: "Asha Rao",
  emailVerified: true,
  phoneNumberVerified: true,
};
const now = new Date("2026-12-22T12:00:00Z");

describe("accountState", () => {
  it("is active with verified email, verified phone and a name", () => {
    expect(accountState(active, now)).toBe("active");
  });

  it.each([
    ["no name (email sign-up sets '')", { ...active, name: "" }],
    ["blank name", { ...active, name: "   " }],
    ["unverified email", { ...active, emailVerified: false }],
    ["no phone yet", { ...active, phoneNumberVerified: null }],
    ["unverified phone", { ...active, phoneNumberVerified: false }],
  ])("needs onboarding: %s", (_, user) => {
    expect(accountState(user, now)).toBe("onboarding");
  });

  it("is banned with no expiry", () => {
    expect(accountState({ ...active, banned: true }, now)).toBe("banned");
  });

  it("is banned until the expiry passes", () => {
    const later = new Date("2026-12-23T00:00:00Z");
    const earlier = new Date("2026-12-21T00:00:00Z");
    expect(
      accountState({ ...active, banned: true, banExpires: later }, now),
    ).toBe("banned");
    expect(
      accountState({ ...active, banned: true, banExpires: earlier }, now),
    ).toBe("active");
  });

  it("checks the ban before onboarding", () => {
    expect(accountState({ ...active, name: "", banned: true }, now)).toBe(
      "banned",
    );
  });
});
