import { describe, expect, expectTypeOf, it } from "vitest";
import { ValidationError } from "./errors";
import {
  formatInr,
  formatRp,
  parseRupees,
  paise,
  rate,
  rateFromDecimal,
  rateToDecimal,
  rp,
  type Paise,
  type Rate,
  type Rp,
} from "./money";

describe("rp", () => {
  it("accepts positive whole amounts, including very large ones", () => {
    expect(rp(1n)).toBe(1n);
    expect(rp(9_000_000_000_000_000n)).toBe(9_000_000_000_000_000n);
  });

  it.each([0n, -1n, -500n])("rejects %s", (value) => {
    expect(() => rp(value)).toThrow(ValidationError);
  });

  it("keeps plain bigints out of Rp parameters", () => {
    expectTypeOf(rp(5n)).toEqualTypeOf<Rp>();
    expectTypeOf<bigint>().not.toExtend<Rp>();
  });
});

describe("paise and rate", () => {
  it("accept positive values", () => {
    expect(paise(10_000n)).toBe(10_000n);
    expect(rate(10_500n)).toBe(10_500n);
  });

  it.each([0n, -1n])("reject %s", (value) => {
    expect(() => paise(value)).toThrow(ValidationError);
    expect(() => rate(value)).toThrow(ValidationError);
  });

  it("can't be swapped for each other or for Rp", () => {
    expectTypeOf<Paise>().not.toExtend<Rp>();
    expectTypeOf<Rp>().not.toExtend<Paise>();
    expectTypeOf<Rate>().not.toExtend<Paise>();
    expectTypeOf<bigint>().not.toExtend<Rate>();
  });
});

describe("rate ↔ Decimal(12,4) text", () => {
  it.each([
    ["1.0000", 10_000n],
    ["1.05", 10_500n],
    ["0.9500", 9_500n],
    ["0.0001", 1n],
    ["12", 120_000n],
    ["99999999.9999", 999_999_999_999n],
  ])("reads %s as %s", (text, expected) => {
    expect(rateFromDecimal(text)).toBe(expected);
  });

  it.each(["", "1.23456", "-1.00", "1e3", "abc", "1.", "0.0000"])(
    "rejects %j",
    (text) => {
      expect(() => rateFromDecimal(text)).toThrow(ValidationError);
    },
  );

  it.each([
    [rate(10_000n), "1.0000"],
    [rate(9_500n), "0.9500"],
    [rate(1n), "0.0001"],
    [rate(999_999_999_999n), "99999999.9999"],
  ])("writes %s as %s", (value, text) => {
    expect(rateToDecimal(value)).toBe(text);
    expect(rateFromDecimal(text)).toBe(value);
  });
});

describe("formatInr", () => {
  it.each([
    [0n, "₹0.00"],
    [5n, "₹0.05"],
    [10_000n, "₹100.00"],
    [123_450n, "₹1,234.50"],
    [5_000_000n, "₹50,000.00"],
    [50_000_000n, "₹5,00,000.00"],
    [900_719_925_474_099_312n, "₹9,00,71,99,25,47,40,993.12"], // a float would print …992
  ])("formats %s paise as %s", (value, text) => {
    expect(formatInr(value)).toBe(text);
  });
});

describe("formatRp", () => {
  it.each([
    [1n, "1 RP"],
    [1_500n, "1,500 RP"],
    [10_00_000n, "10,00,000 RP"],
  ])("formats %s as %s", (value, text) => {
    expect(formatRp(value)).toBe(text);
  });
});

describe("parseRupees", () => {
  it.each([
    ["500", 50_000n],
    ["500.5", 50_050n],
    ["500.50", 50_050n],
    [" 0.01 ", 1n],
    ["50000", 5_000_000n],
  ])("reads %j as %s paise", (text, expected) => {
    expect(parseRupees(text)).toBe(expected);
  });

  it.each(["", "abc", "1,000", "500.123", "-5", "1e3", ".5", "0", "0.00"])(
    "rejects %j",
    (text) => {
      expect(() => parseRupees(text)).toThrow(ValidationError);
    },
  );
});
