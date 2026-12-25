import { describe, expect, it } from "vitest";
import { badgeText } from "./badge";

describe("badgeText", () => {
  it.each([
    [0, ""],
    [1, "1"],
    [9, "9"],
    [10, "9+"],
    [12, "9+"],
  ])("%i unread → %j", (n, text) => {
    expect(badgeText(n)).toBe(text);
  });
});
