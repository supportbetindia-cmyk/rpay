import { RateLimitedError } from "./errors";

/** Counts hits per key in a fixed window. Shared by every module that throttles users. */
export interface RateLimiter {
  hit(
    key: string,
    limit: number,
    windowSec: number,
  ): Promise<{ allowed: boolean; retryAfterSec: number }>;
}

/** Throws RateLimitedError when over the limit. Call before any DB work, so a blocked request costs nothing. */
export async function throttle(
  limiter: RateLimiter,
  key: string,
  limit: number,
  windowSec: number,
): Promise<void> {
  const { allowed, retryAfterSec } = await limiter.hit(key, limit, windowSec);
  if (!allowed) throw new RateLimitedError(retryAfterSec);
}
