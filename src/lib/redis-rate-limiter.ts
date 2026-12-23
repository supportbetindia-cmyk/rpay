import type Redis from "ioredis";
import { UnavailableError } from "@/core/errors";
import type { RateLimiter } from "@/core/rate-limiter";

/** Fixed-window counter: the first hit in a window creates the key with a TTL. */
export class RedisRateLimiter implements RateLimiter {
  constructor(private readonly redis: Redis) {}

  async hit(key: string, limit: number, windowSec: number) {
    // One atomic MULTI: create the key with its expiry only if absent, then count.
    // Setting the TTL in the same transaction means a key can never be left without expiry.
    const results = await this.redis
      .multi()
      .set(key, 0, "EX", windowSec, "NX")
      .incr(key)
      .ttl(key)
      .exec();

    if (!results || results.some(([err]) => err)) {
      throw new UnavailableError(`Rate limiter transaction failed for ${key}`);
    }
    const count = Number(results[1]?.[1]);
    const ttl = Number(results[2]?.[1]);

    return { allowed: count <= limit, retryAfterSec: Math.max(ttl, 0) };
  }
}
