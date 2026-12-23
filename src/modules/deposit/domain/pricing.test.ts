import { describe, expect, it } from "vitest";
import { ValidationError } from "@/core/errors";
import { paise, rate, rp } from "@/core/money";
import { priceForRp, rpForPaise } from "./pricing";

const ONE = rate(10_000n); // ₹1.0000 per RP

describe("priceForRp", () => {
  it("prices whole rupee rates exactly", () => {
    expect(priceForRp(rp(500n), ONE)).toBe(50_000n); // ₹500.00
    expect(priceForRp(rp(1n), rate(12_345n))).toBe(124n); // ₹1.2345 → 123.45 paise → 124
  });

  it("rounds a fractional paisa up, never down", () => {
    expect(priceForRp(rp(1n), rate(10_001n))).toBe(101n); // 100.01 paise
    expect(priceForRp(rp(100n), rate(10_001n))).toBe(10_001n); // exact, no rounding
    expect(priceForRp(rp(3n), rate(3_333n))).toBe(100n); // 99.99 paise
  });

  it("stays exact for amounts far beyond Number.MAX_SAFE_INTEGER", () => {
    expect(priceForRp(rp(9_007_199_254_740_993n), ONE)).toBe(
      900_719_925_474_099_300n,
    );
  });
});

describe("rpForPaise", () => {
  it("buys whole RP, rounding down", () => {
    expect(rpForPaise(paise(50_000n), ONE)).toBe(500n);
    expect(rpForPaise(paise(50_000n), rate(10_500n))).toBe(476n); // ₹500 / ₹1.05 = 476.19
  });

  it("throws when the budget can't buy 1 RP", () => {
    expect(() => rpForPaise(paise(99n), ONE)).toThrow(ValidationError);
  });

  // Rule D1 + Q3: typing INR never makes the user pay more than they typed.
  it.each([
    [50_000n, 10_500n],
    [10_000n, 9_999n],
    [12_345n, 3_333n],
    [5_000_000n, 10_001n],
    [101n, 10_001n],
  ])(
    "price of the RP that ₹%s paise buys at %s is ≤ the budget, and 1 RP more is over it",
    (budget, r) => {
      const amount = rpForPaise(paise(budget), rate(r));
      expect(priceForRp(amount, rate(r))).toBeLessThanOrEqual(budget);
      expect(priceForRp(rp(amount + 1n), rate(r))).toBeGreaterThan(budget);
    },
  );
});
