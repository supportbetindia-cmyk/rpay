import { describe, expect, it } from "vitest";
import { ValidationError } from "@/core/errors";
import { normalizeUtr } from "./utr";

describe("normalizeUtr", () => {
  it.each([
    "402188361170",
    "4021 8836 1170",
    "4021-8836-1170",
    "  402188361170  ",
    "4021\t8836\n1170",
  ])("normalizes %j to 402188361170", (input) => {
    expect(normalizeUtr(input)).toBe("402188361170");
  });

  it("keeps leading zeros (a UTR is text, not a number)", () => {
    expect(normalizeUtr("0000 1234 5678")).toBe("000012345678");
  });

  it.each([
    "",
    "40218836117",
    "4021883611701",
    "40218836117O",
    "4021.8836.1170",
    "١٢٣٤٥٦٧٨٩٠١٢",
  ])("rejects %j", (input) => {
    expect(() => normalizeUtr(input)).toThrow(ValidationError);
  });
});
