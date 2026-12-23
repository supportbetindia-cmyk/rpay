import { describe, expect, it } from "vitest";
import { expiresAtFor, isExpired, payByFor } from "./expiry";

const created = new Date("2026-12-22T10:00:00.000Z");

describe("expiry", () => {
  it("gives 30 minutes to pay and 24 hours to submit the UTR", () => {
    expect(payByFor(created).toISOString()).toBe("2026-12-22T10:30:00.000Z");
    expect(expiresAtFor(created).toISOString()).toBe(
      "2026-12-23T10:00:00.000Z",
    );
  });

  it("is not expired at minute 31 (paying late still allows a UTR)", () => {
    expect(
      isExpired(expiresAtFor(created), new Date("2026-12-22T10:31:00.000Z")),
    ).toBe(false);
  });

  it("expires at the exact instant, not a millisecond later", () => {
    const expiresAt = expiresAtFor(created);
    expect(isExpired(expiresAt, new Date(expiresAt.getTime() - 1))).toBe(false);
    expect(isExpired(expiresAt, expiresAt)).toBe(true);
  });
});
