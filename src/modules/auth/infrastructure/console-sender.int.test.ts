import "dotenv/config";
import Redis from "ioredis";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import { ConsoleSender } from "./console-sender";

const redis = new Redis(process.env.REDIS_URL ?? "");
const TO = "Test.User@Example.com";
const KEY = "dev:otp:test.user@example.com";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

afterAll(async () => {
  await redis.del(KEY);
  await redis.quit();
});

describe("ConsoleSender", () => {
  it("mirrors the code to dev:otp:<to> (lowercased) with a 300s expiry", async () => {
    vi.spyOn(console, "info").mockImplementation(() => {});
    await new ConsoleSender(redis).send(TO, "123456");

    expect(await redis.get(KEY)).toBe("123456");
    const ttl = await redis.ttl(KEY);
    expect(ttl).toBeGreaterThan(0);
    expect(ttl).toBeLessThanOrEqual(300);
  });

  it("refuses to be created in production", () => {
    vi.stubEnv("NODE_ENV", "production");
    expect(() => new ConsoleSender(redis)).toThrow(/production/);
  });

  it("can be created while `next build` collects pages", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXT_PHASE", "phase-production-build");
    expect(() => new ConsoleSender(redis)).not.toThrow();
  });
});
