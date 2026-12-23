import { describe, expect, it } from "vitest";
import { ValidationError } from "@/core/errors";
import { paise, rate, rp } from "@/core/money";
import { checkAmount, checkDaily, needsSecondAdmin } from "./limits";
import { normalizePayoutRef } from "./payout-ref";
import { payoutFor } from "./pricing";

describe("payoutFor", () => {
  it.each([
    [100n, 9_500n, 9_500n], //       100 RP at ₹0.9500 = ₹95.00
    [101n, 9_500n, 9_595n], //       ₹95.95
    [1n, 9_999n, 99n], //            ₹0.9999 → 99.99 paise floors to 99
    [333n, 9_875n, 32_883n], //      328.83... ₹ floors
  ])("%s RP at rate %s → %s paise (floored)", (r, sell, out) => {
    expect(payoutFor(rp(r), rate(sell))).toBe(out);
  });
});

describe("limits", () => {
  it("refuses below 100 RP and above ₹25,000; accepts the edges", () => {
    expect(() => checkAmount(rp(99n), paise(9_405n))).toThrow(ValidationError);
    expect(() => checkAmount(rp(100n), paise(9_500n))).not.toThrow();
    expect(() => checkAmount(rp(26_316n), paise(2_500_000n))).not.toThrow();
    expect(() => checkAmount(rp(26_317n), paise(2_500_001n))).toThrow(
      "₹25,000.00 per sell",
    );
  });

  it("refuses a sell that takes today's total over ₹25,000, saying what's left", () => {
    expect(() => checkDaily(2_000_000n, paise(500_000n))).not.toThrow();
    expect(() => checkDaily(2_000_000n, paise(500_001n))).toThrow(
      "You can sell ₹5,000.00 more today",
    );
    expect(() => checkDaily(2_500_000n, paise(100n))).toThrow(
      "reached today's",
    );
  });

  it("needs a second admin from ₹10,000", () => {
    expect(needsSecondAdmin(999_999n)).toBe(false);
    expect(needsSecondAdmin(1_000_000n)).toBe(true);
  });
});

describe("normalizePayoutRef", () => {
  it("drops spaces and upper-cases", () => {
    expect(normalizePayoutRef(" 4021 8836 1170 ")).toBe("402188361170");
    expect(normalizePayoutRef("sbin1234567890123")).toBe("SBIN1234567890123");
  });
  it.each(["12345", "A".repeat(36), "1234-5678", ""])("rejects %j", (v) => {
    expect(() => normalizePayoutRef(v)).toThrow(ValidationError);
  });
});
