import { describe, expect, it } from "vitest";
import { ValidationError } from "@/core/errors";
import { maskAccount, normalizeAccountNumber, normalizeIfsc } from "./payout";

describe("normalizeAccountNumber", () => {
  it.each([
    ["1234 5678 9012", "123456789012"],
    ["1234-5678-9", "123456789"],
    ["123456789012345678", "123456789012345678"],
  ])("%j → %j", (input, out) => {
    expect(normalizeAccountNumber(input)).toBe(out);
  });

  it.each(["12345678", "1234567890123456789", "12345678a9", ""])(
    "rejects %j",
    (input) => {
      expect(() => normalizeAccountNumber(input)).toThrow(ValidationError);
    },
  );
});

describe("normalizeIfsc", () => {
  it("upper-cases and trims", () => {
    expect(normalizeIfsc(" hdfc0001234 ")).toBe("HDFC0001234");
  });
  it.each(["HDFC1001234", "HDF00001234", "HDFC000123", "HDFC00012345"])(
    "rejects %j",
    (input) => {
      expect(() => normalizeIfsc(input)).toThrow(ValidationError);
    },
  );
});

describe("maskAccount", () => {
  it("shows only the last 4 digits", () => {
    expect(maskAccount("9012")).toBe("•••• 9012");
  });
});
