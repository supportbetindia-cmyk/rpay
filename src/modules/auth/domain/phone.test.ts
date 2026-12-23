import { describe, expect, it } from "vitest";
import { normalizeIndianMobile } from "./phone";

describe("normalizeIndianMobile", () => {
  it.each([
    ["9876543210", "+919876543210"],
    ["+919876543210", "+919876543210"],
    ["+91 98765 43210", "+919876543210"],
    ["919876543210", "+919876543210"],
    ["09876543210", "+919876543210"],
    ["98765-43210", "+919876543210"],
    ["9198765432", "+919198765432"], // 10 digits starting with 91: not a prefix
    ["1234567890", null], // first digit must be 6-9
    ["987654321", null], // 9 digits
    ["98765432100", null], // 11 digits without leading 0
    ["+14155550123", null], // not India
    ["98765abcde", null],
    ["", null],
  ])("%s → %s", (input, expected) => {
    expect(normalizeIndianMobile(input)).toBe(expected);
  });
});
