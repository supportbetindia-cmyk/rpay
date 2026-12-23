// Composition root and public API of the auth module.
// Everything outside src/modules/auth imports from here, never from the layers directly.
import { env } from "@/env";
import { redis } from "@/lib/redis";
import { RedisRateLimiter } from "@/lib/redis-rate-limiter";
import { makeCheckOtpQuota } from "./application/check-otp-quota";
import { makeAuth } from "./infrastructure/better-auth";
import { makeOtpSenders } from "./infrastructure/otp-senders";
import { makeGuards } from "./presentation/guards";

export const auth = makeAuth({
  senders: makeOtpSenders(
    {
      resendApiKey: env.RESEND_API_KEY,
      emailFrom: env.EMAIL_FROM,
      msg91AuthKey: env.MSG91_AUTH_KEY,
      msg91TemplateId: env.MSG91_OTP_TEMPLATE_ID,
    },
    redis,
  ),
  checkOtpQuota: makeCheckOtpQuota({ limiter: new RedisRateLimiter(redis) }),
});

export const { getCurrentUser, requireUser, requireRole, requireRecentRole } =
  makeGuards(auth);

/** Admin spec P4: ends all of a user's sessions (Redis), e.g. after a role change or suspension. */
export async function revokeUserSessions(userId: string): Promise<void> {
  const ctx = await auth.$context;
  await ctx.internalAdapter.deleteUserSessions(userId);
}

export { accountState } from "./domain/account";
export {
  hasRole,
  isRole,
  roleLabel,
  ROLES,
  type Role,
} from "@/core/roles";
export { safeNextPath } from "./presentation/next-path";

export { OnboardingForm } from "./presentation/components/onboarding-form";
export { SignInForm } from "./presentation/components/sign-in-form";
export { SignOutButton } from "./presentation/components/sign-out-button";
