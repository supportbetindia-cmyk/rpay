import { describe, expect, it } from "vitest";
import { actionLabel, changeLines } from "./change-lines";

describe("changeLines", () => {
  it("shows a status change with screen labels", () => {
    expect(
      changeLines({ status: "UNDER_REVIEW" }, { status: "APPROVED" }),
    ).toEqual([{ label: "status", from: "Under review", to: "Approved" }]);
  });

  it("shows a value only in after without an arrow", () => {
    expect(changeLines(undefined, { upiId: "shop@okaxis" })).toEqual([
      { label: "UPI ID", to: "shop@okaxis" },
    ]);
  });

  it("formats paise and RP from exact digit strings, beyond safe integers", () => {
    expect(
      changeLines(null, {
        inrPaise: "95000",
        rpAmount: "9007199254740993",
        dailyCapPaise: "10000000",
      }),
    ).toEqual([
      { label: "amount", to: "₹950.00" },
      { label: "RP", to: "9,00,71,99,25,47,40,993 RP" },
      { label: "daily limit", to: "₹1,00,000.00" },
    ]);
  });

  it("shows null, missing and empty as a dash", () => {
    expect(
      changeLines(
        { claimedById: "u_1", banReason: null },
        { claimedById: null, utr: "" },
      ),
    ).toEqual([
      { label: "picked up by", from: "u_1", to: "—" },
      { label: "reason", to: "—" },
      { label: "UTR", to: "—" },
    ]);
  });

  it("shows roles, booleans and nested values readably", () => {
    expect(
      changeLines(
        { role: "USER", banned: false },
        { role: "FINANCE", banned: true, extra: { a: 1 } },
      ),
    ).toEqual([
      { label: "role", from: "Member", to: "Finance" },
      { label: "suspended", from: "no", to: "yes" },
      { label: "extra", to: '{"a":1}' },
    ]);
  });

  it("shows an unchanged value without an arrow", () => {
    expect(
      changeLines(
        { buy: "1.0000", sell: "0.9500" },
        { buy: "1.0100", sell: "0.9500" },
      ),
    ).toEqual([
      { label: "buy rate", from: "1.0000", to: "1.0100" },
      { label: "sell rate", to: "0.9500" },
    ]);
  });

  it("keeps before's key order, then after-only keys", () => {
    const lines = changeLines({ b: "1", a: "1" }, { c: "2", a: "2", b: "2" });
    expect(lines.map((l) => l.label)).toEqual(["b", "a", "c"]);
  });

  it("ignores JSON that isn't an object", () => {
    expect(changeLines("x", [1, 2])).toEqual([]);
  });
});

describe("actionLabel", () => {
  it("puts known actions in words and leaves unknown ones as stored", () => {
    expect(actionLabel("withdrawal.release")).toBe("Handed back a sell");
    expect(actionLabel("rate.set")).toBe("Changed the rates");
    expect(actionLabel("something.new")).toBe("something.new");
  });
});
