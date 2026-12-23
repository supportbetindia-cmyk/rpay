import "dotenv/config";
import { randomUUID } from "node:crypto";
import Redis from "ioredis";
import { afterAll, describe, expect, it } from "vitest";
import { RedisRateLimiter } from "./redis-rate-limiter";

const redis = new Redis(process.env.REDIS_URL ?? "");
const limiter = new RedisRateLimiter(redis);
const usedKeys: string[] = [];

function testKey() {
  const key = `test:rl:${randomUUID()}`;
  usedKeys.push(key);
  return key;
}

afterAll(async () => {
  if (usedKeys.length) await redis.del(...usedKeys);
  await redis.quit();
});

describe("RedisRateLimiter", () => {
  it("allows 3 hits and blocks the 4th", async () => {
    const key = testKey();
    for (let i = 0; i < 3; i++) {
      expect((await limiter.hit(key, 3, 900)).allowed).toBe(true);
    }
    const fourth = await limiter.hit(key, 3, 900);
    expect(fourth.allowed).toBe(false);
    expect(fourth.retryAfterSec).toBeGreaterThan(0);
    expect(fourth.retryAfterSec).toBeLessThanOrEqual(900);
  });

  it("sets an expiry on the key", async () => {
    const key = testKey();
    await limiter.hit(key, 3, 900);
    const ttl = await redis.ttl(key);
    expect(ttl).toBeGreaterThan(0);
    expect(ttl).toBeLessThanOrEqual(900);
  });

  it("allows again after the window expires", async () => {
    const key = testKey();
    expect((await limiter.hit(key, 1, 1)).allowed).toBe(true);
    expect((await limiter.hit(key, 1, 1)).allowed).toBe(false);
    await new Promise((resolve) => setTimeout(resolve, 2100));
    expect((await limiter.hit(key, 1, 1)).allowed).toBe(true);
  });
});
