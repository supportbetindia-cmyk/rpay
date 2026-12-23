import type Redis from "ioredis";
import type { OtpSender } from "../application/ports";

const DEV_OTP_TTL_SEC = 300;

/**
 * Dev/test only: prints the OTP instead of sending it, and mirrors it to
 * Redis at `dev:otp:<to>` so Playwright can read it.
 */
export class ConsoleSender implements OtpSender {
  constructor(private readonly redis: Redis) {
    // Last line of defence; composition should never build this in production.
    // `next build` also runs with NODE_ENV=production while importing modules,
    // without provider keys (env.ts skips that check in the same phase).
    if (
      process.env.NODE_ENV === "production" &&
      process.env.NEXT_PHASE !== "phase-production-build"
    ) {
      throw new Error("ConsoleSender must not be used in production");
    }
  }

  async send(to: string, code: string) {
    console.info(`[dev otp] ${to}: ${code}`);
    await this.redis.set(
      `dev:otp:${to.toLowerCase()}`,
      code,
      "EX",
      DEV_OTP_TTL_SEC,
    );
  }
}
