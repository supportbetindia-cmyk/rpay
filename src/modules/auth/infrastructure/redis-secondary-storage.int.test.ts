import "dotenv/config";
import { randomUUID } from "node:crypto";
import Redis from "ioredis";
import { afterAll, describe, expect, it } from "vitest";
import { makeRedisSecondaryStorage } from "./redis-secondary-storage";

const redis = new Redis(process.env.REDIS_URL ?? "");
const storage = makeRedisSecondaryStorage(redis);
const usedKeys: string[] = [];

function testKey() {
  const key = `test:ss:${randomUUID()}`;
  usedKeys.push(key);
  return key;
}

afterAll(async () => {
  if (usedKeys.length) await redis.del(...usedKeys);
  await redis.quit();
});

describe("RedisSecondaryStorage", () => {
  it("sets with a TTL and gets the value back", async () => {
    const key = testKey();
    await storage.set(key, "v1", 60);
    expect(await storage.get(key)).toBe("v1");
    const ttl = await redis.ttl(key);
    expect(ttl).toBeGreaterThan(0);
    expect(ttl).toBeLessThanOrEqual(60);
  });

  it("sets without a TTL when none is given", async () => {
    const key = testKey();
    await storage.set(key, "v2");
    expect(await redis.ttl(key)).toBe(-1);
  });

  it("getAndDelete returns the value once", async () => {
    const key = testKey();
    await storage.set(key, "once", 60);
    expect(await storage.getAndDelete(key)).toBe("once");
    expect(await storage.get(key)).toBeNull();
  });

  it("increment counts up and keeps a TTL", async () => {
    const key = testKey();
    expect(await storage.increment(key, 60)).toBe(1);
    expect(await storage.increment(key, 60)).toBe(2);
    expect(await redis.ttl(key)).toBeGreaterThan(0);
  });

  it("delete removes the key", async () => {
    const key = testKey();
    await storage.set(key, "gone", 60);
    await storage.delete(key);
    expect(await storage.get(key)).toBeNull();
  });
});
