import { describe, expect, it } from "vitest";
import { makeLogger } from "./logger";

describe("logger", () => {
  it("redacts secrets at top level and one level deep", () => {
    const lines: string[] = [];
    const log = makeLogger(
      { write: (s: string) => void lines.push(s) },
      "info",
    );

    log.info(
      {
        code: "123456",
        user: { otp: "999999", accountNumber: "12345678" },
        to: "+919876543210",
      },
      "otp sent",
    );

    const out = JSON.parse(lines[0] ?? "{}");
    expect(out.code).toBe("[Redacted]");
    expect(out.user.otp).toBe("[Redacted]");
    expect(out.user.accountNumber).toBe("[Redacted]");
    expect(out.to).toBe("+919876543210");
    expect(out.msg).toBe("otp sent");
  });

  it("is silent in tests by default", () => {
    const lines: string[] = [];
    const log = makeLogger({ write: (s: string) => void lines.push(s) });
    log.error("should not appear");
    expect(lines).toHaveLength(0);
  });
});
