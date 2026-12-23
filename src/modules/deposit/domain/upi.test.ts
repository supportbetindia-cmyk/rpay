import { describe, expect, it } from "vitest";
import { UnavailableError } from "@/core/errors";
import { paise } from "@/core/money";
import { pickUpiAccount } from "./upi";

const acc = (id: string, cap = 1_000_000n) => ({ id, dailyCapPaise: cap });

describe("pickUpiAccount", () => {
  it("picks the least used account", () => {
    const used = new Map([
      ["a", 500_000n],
      ["b", 100_000n],
    ]);
    expect(pickUpiAccount([acc("a"), acc("b")], used, paise(10_000n)).id).toBe(
      "b",
    );
  });

  it("treats an account with no orders today as unused, and breaks ties by list order", () => {
    expect(
      pickUpiAccount([acc("a"), acc("b")], new Map(), paise(10_000n)).id,
    ).toBe("a");
  });

  it("skips an account this order would push over its cap, and allows filling it exactly", () => {
    const used = new Map([
      ["a", 990_000n],
      ["b", 995_000n],
    ]);
    expect(pickUpiAccount([acc("a"), acc("b")], used, paise(10_000n)).id).toBe(
      "a",
    ); // exactly full
    expect(() =>
      pickUpiAccount([acc("a"), acc("b")], used, paise(10_001n)),
    ).toThrow(UnavailableError);
  });

  it("throws UnavailableError when there are no accounts", () => {
    expect(() => pickUpiAccount([], new Map(), paise(10_000n))).toThrow(
      "Buying is unavailable right now",
    );
  });

  it("returns the caller's own object, with its extra fields", () => {
    const full = { id: "a", dailyCapPaise: 1_000_000n, upiId: "a@nopsp" };
    expect(pickUpiAccount([full], new Map(), paise(10_000n))).toBe(full);
  });
});
