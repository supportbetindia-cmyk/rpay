import { describe, expect, it } from "vitest";
import { safeNextPath } from "./next-path";

describe("safeNextPath", () => {
  it.each(["/admin/withdrawals?status=PROCESSING", "/dashboard", "/"])(
    "keeps the site path %s",
    (path) => expect(safeNextPath(path)).toBe(path),
  );

  it.each([
    "//evil.com",
    "/\\evil.com",
    "/\t/evil.com",
    "/admin\n",
    "https://evil.com",
    "admin",
    "",
  ])("refuses %j", (value) => expect(safeNextPath(value)).toBeNull());

  it.each([undefined, null, 42, ["/admin"]])("refuses a non-string %j", (v) =>
    expect(safeNextPath(v)).toBeNull(),
  );
});
