import { describe, expect, it } from "vitest";
import { istDayStart } from "./time";

describe("istDayStart", () => {
  // IST midnight = 18:30 UTC the previous day.
  it.each([
    ["2026-12-22T18:29:59.999Z", "2026-12-21T18:30:00.000Z"], // 23:59:59 IST on the 22nd
    ["2026-12-22T18:30:00.000Z", "2026-12-22T18:30:00.000Z"], // 00:00 IST on the 23rd
    ["2026-12-22T18:31:00.000Z", "2026-12-22T18:30:00.000Z"],
    ["2026-12-23T05:00:00.000Z", "2026-12-22T18:30:00.000Z"], // 10:30 IST
    ["2027-01-01T00:00:00.000Z", "2026-12-31T18:30:00.000Z"], // across a year boundary
  ])("%s → %s", (now, start) => {
    expect(istDayStart(new Date(now)).toISOString()).toBe(start);
  });
});
