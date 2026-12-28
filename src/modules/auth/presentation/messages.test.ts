import { describe, expect, it } from "vitest";
import { authErrorMessage } from "./messages";

describe("authErrorMessage", () => {
  it("maps any 429 to the wait message, whatever the code", () => {
    expect(authErrorMessage({ status: 429 })).toMatch(/wait a few minutes/);
    expect(
      authErrorMessage({ status: 429, code: "TOO_MANY_REQUESTS" }),
    ).toMatch(/wait a few minutes/);
  });

  it("gives a wrong code and an unregistered number the same message (R7)", () => {
    const wrong = authErrorMessage({ status: 400, code: "INVALID_OTP" });
    expect(
      authErrorMessage({ status: 400, code: "PHONE_NUMBER_NOT_EXIST" }),
    ).toBe(wrong);
    expect(authErrorMessage({ status: 400, code: "OTP_NOT_FOUND" })).toBe(
      wrong,
    );
  });

  it.each([
    ["OTP_EXPIRED", /expired/],
    ["TOO_MANY_ATTEMPTS", /Too many wrong tries/],
    ["BANNED_USER", /suspended/],
    ["PHONE_NUMBER_EXIST", /already linked/],
    ["SMS_UNAVAILABLE", /Please use email/],
  ])("maps %s", (code, text) => {
    expect(authErrorMessage({ status: 400, code })).toMatch(text);
  });

  it("falls back for unknown or missing codes", () => {
    expect(authErrorMessage({ status: 500 })).toBe(
      "Something went wrong. Please try again.",
    );
    expect(authErrorMessage({ status: 400, code: "toString" })).toBe(
      "Something went wrong. Please try again.",
    );
  });
});
