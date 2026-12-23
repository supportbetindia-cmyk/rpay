import { RateLimitedError } from "@/core/errors";
import type { RateLimiter } from "@/core/rate-limiter";
import type { OtpChannel } from "./ports";

const SEND_LIMIT = 3;
const WINDOW_SEC = 15 * 60;

/**
 * Spec R5: at most 3 OTP sends per 15 minutes per identifier.
 * Runs before an OTP is generated, so a blocked request never costs an SMS.
 */
export function makeCheckOtpQuota(deps: { limiter: RateLimiter }) {
  return async (channel: OtpChannel, to: string): Promise<void> => {
    // Lowercase so "A@x.com" and "a@x.com" share one counter.
    const key = `otp:send:${channel}:${to.toLowerCase()}`;
    const { allowed, retryAfterSec } = await deps.limiter.hit(
      key,
      SEND_LIMIT,
      WINDOW_SEC,
    );
    if (!allowed) throw new RateLimitedError(retryAfterSec);
  };
}
