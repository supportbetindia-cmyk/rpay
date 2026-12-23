import { describe, expect, it } from "vitest";
import { ValidationError } from "@/core/errors";
import { paise } from "@/core/money";
import { checkAmount, checkDaily } from "./limits";

describe("checkAmount", () => {
  it.each([10_000n, 2_500_000n, 5_000_000n])("accepts %s paise", (value) => {
    expect(() => checkAmount(paise(value))).not.toThrow();
  });

  it("rejects ₹99.99 with the minimum", () => {
    expect(() => checkAmount(paise(9_999n))).toThrow("The minimum is ₹100.00");
  });

  it("rejects ₹50,000.01 with the maximum", () => {
    expect(() => checkAmount(paise(5_000_001n))).toThrow(
      "The maximum is ₹50,000.00 per order",
    );
  });
});

describe("checkDaily", () => {
  it("allows reaching the limit exactly", () => {
    expect(() => checkDaily(4_000_000n, paise(1_000_000n))).not.toThrow();
  });

  it("says how much is left when the order would go over", () => {
    expect(() => checkDaily(4_000_000n, paise(1_000_001n))).toThrow(
      "You can buy ₹10,000.00 more today",
    );
  });

  it("says the limit is reached when nothing is left", () => {
    let error: unknown;
    try {
      checkDaily(5_000_000n, paise(10_000n));
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(ValidationError);
    expect((error as Error).message).toContain(
      "reached today's ₹50,000.00 limit",
    );
  });
});
