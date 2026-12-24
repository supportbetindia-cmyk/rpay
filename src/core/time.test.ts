import { describe, expect, it } from "vitest";
import { istDayStart, statWindows } from "./time";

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

describe("statWindows", () => {
  it.each([
    ["2026-12-22T18:40:00.000Z", "2026-12-22T18:30:00.000Z"], // 00:10 IST on the 23rd: that midnight
    ["2026-12-23T18:20:00.000Z", "2026-12-22T18:30:00.000Z"], // 23:50 IST on the 23rd: same day
  ])("at %s today starts %s", (now, today) => {
    expect(statWindows(new Date(now)).today.toISOString()).toBe(today);
  });

  it("week and month start 6 and 29 IST midnights before today", () => {
    const w = statWindows(new Date("2026-12-23T05:00:00.000Z"));
    expect(w.week.toISOString()).toBe("2026-12-16T18:30:00.000Z");
    expect(w.month.toISOString()).toBe("2026-11-23T18:30:00.000Z");
  });
});
