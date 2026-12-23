import type { SecondaryStorage } from "better-auth";
import type Redis from "ioredis";
import { UnavailableError } from "@/core/errors";

/** Better Auth's session/rate-limit storage backed by Redis. TTLs are in seconds. */
export function makeRedisSecondaryStorage(redis: Redis): SecondaryStorage {
  return {
    get: (key) => redis.get(key),
    getAndDelete: (key) => redis.getdel(key),
    async increment(key, ttl) {
      // Same pattern as RedisRateLimiter: the key gets its TTL in the same transaction it is created.
      const results = await redis
        .multi()
        .set(key, 0, "EX", ttl, "NX")
        .incr(key)
        .exec();
      if (!results || results.some(([err]) => err)) {
        throw new UnavailableError(`Redis increment failed for ${key}`);
      }
      return Number(results[1]?.[1]);
    },
    async set(key, value, ttl) {
      if (ttl) await redis.set(key, value, "EX", ttl);
      else await redis.set(key, value);
    },
    async delete(key) {
      await redis.del(key);
    },
  };
}
