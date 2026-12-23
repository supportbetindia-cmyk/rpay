import { describe, expect, it } from "vitest";
import { newReference } from "./reference";

describe("newReference", () => {
  it("is the prefix plus 8 Crockford characters (no I, L, O, U)", () => {
    expect(newReference("WD")).toMatch(/^WD[0-9A-HJKMNP-TV-Z]{8}$/);
    expect(newReference("RP")).toMatch(/^RP[0-9A-HJKMNP-TV-Z]{8}$/);
  });

  it("doesn't repeat across 1,000 calls", () => {
    const refs = new Set(
      Array.from({ length: 1000 }, () => newReference("WD")),
    );
    expect(refs.size).toBe(1000);
  });
});
