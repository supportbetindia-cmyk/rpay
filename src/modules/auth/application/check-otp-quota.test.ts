import { describe, expect, it } from "vitest";
import { RateLimitedError } from "@/core/errors";
import { makeCheckOtpQuota } from "./check-otp-quota";
import type { RateLimiter } from "@/core/rate-limiter";

// Counts hits per key and ignores time; expiry is tested against real Redis.
class FakeLimiter implements RateLimiter {
  keys: string[] = [];
  private counts = new Map<string, number>();
  async hit(key: string, limit: number) {
    this.keys.push(key);
    const count = (this.counts.get(key) ?? 0) + 1;
    this.counts.set(key, count);
    return { allowed: count <= limit, retryAfterSec: 900 };
  }
}

function setup() {
  const limiter = new FakeLimiter();
  return { limiter, check: makeCheckOtpQuota({ limiter }) };
}

const PHONE = "+919876543210";

describe("checkOtpQuota", () => {
  it("allows 3 requests and blocks the 4th with retryAfterSec", async () => {
    const { check } = setup();
    for (let i = 0; i < 3; i++) await check("sms", PHONE);

    const fourth = check("sms", PHONE);
    await expect(fourth).rejects.toBeInstanceOf(RateLimitedError);
    await expect(fourth).rejects.toMatchObject({ retryAfterSec: 900 });
  });

  it("counts identifiers separately", async () => {
    const { check } = setup();
    for (let i = 0; i < 3; i++) await check("sms", PHONE);
    await expect(check("sms", "+919123456789")).resolves.toBeUndefined();
  });

  it("counts channels separately", async () => {
    const { limiter, check } = setup();
    await check("sms", "x");
    await check("email", "x");
    expect(limiter.keys).toEqual(["otp:send:sms:x", "otp:send:email:x"]);
  });

  it("treats email case-insensitively", async () => {
    const { check } = setup();
    for (let i = 0; i < 3; i++) await check("email", "A@x.com");
    await expect(check("email", "a@x.com")).rejects.toBeInstanceOf(
      RateLimitedError,
    );
  });
});
