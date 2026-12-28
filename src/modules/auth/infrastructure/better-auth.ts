import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import {
  APIError,
  createAuthMiddleware,
  getSessionFromCtx,
} from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { admin, emailOTP, phoneNumber } from "better-auth/plugins";
import { adminAc, userAc } from "better-auth/plugins/admin/access";
import { RateLimitedError } from "@/core/errors";
import { env } from "@/env";
import { db } from "@/lib/db";
import { redis } from "@/lib/redis";
import type { makeCheckOtpQuota } from "../application/check-otp-quota";
import type { OtpChannel } from "../application/ports";
import type { OtpSenders } from "./otp-senders";
import type { Role } from "@/core/roles";
import { normalizeIndianMobile } from "../domain/phone";
import { makeRedisSecondaryStorage } from "./redis-secondary-storage";

type CheckOtpQuota = ReturnType<typeof makeCheckOtpQuota>;

// Better Auth's own admin endpoints (ban, set role…) are for ADMIN and above only.
// Staff powers like approving deposits come from our requireRole(), not from here.
const BETTER_AUTH_ROLES = {
  USER: userAc,
  SUPPORT: userAc,
  FINANCE: userAc,
  ADMIN: adminAc,
  SUPER_ADMIN: adminAc,
} satisfies Record<Role, unknown>;

// Created once so its endpoint list can be disabled below.
const adminPlugin = admin({
  roles: BETTER_AUTH_ROLES,
  defaultRole: "USER",
  adminRoles: ["ADMIN", "SUPER_ADMIN"],
});

// Spec R4: 6 digits, 5 minutes, 5 attempts.
const OTP_OPTIONS = { otpLength: 6, expiresIn: 300, allowedAttempts: 10 };

// Which request field holds the recipient, per OTP-sending endpoint.
const OTP_SEND_PATHS: Record<string, { channel: OtpChannel; field: string }> = {
  "/email-otp/send-verification-otp": { channel: "email", field: "email" },
  "/phone-number/send-otp": { channel: "sms", field: "phoneNumber" },
};

function readString(body: unknown, field: string): string | undefined {
  if (typeof body !== "object" || body === null) return undefined;
  const value: unknown = (body as Record<string, unknown>)[field];
  return typeof value === "string" ? value : undefined;
}

function readBool(body: unknown, field: string): boolean {
  return (
    typeof body === "object" &&
    body !== null &&
    (body as Record<string, unknown>)[field] === true
  );
}

export function makeAuth({
  senders,
  checkOtpQuota,
}: {
  senders: OtpSenders;
  checkOtpQuota: CheckOtpQuota;
}) {
  return betterAuth({
    secret: env.BETTER_AUTH_SECRET,
    baseURL: env.BETTER_AUTH_URL,
    database: prismaAdapter(db, { provider: "postgresql" }),
    secondaryStorage: makeRedisSecondaryStorage(redis),

    disabledPaths: [
      "/sign-in/phone-number",
      "/phone-number/request-password-reset",
      "/phone-number/reset-password",
      "/email-otp/request-password-reset",
      "/email-otp/reset-password",
      "/forget-password/email-otp",
      "/email-otp/request-email-change",
      "/email-otp/change-email",
      // Spec P1: Better Auth's own admin endpoints (set role, impersonate, delete user…) skip our
      // rank rules and the audit log. Admin changes go through our server actions instead.
      ...Object.values(adminPlugin.endpoints).map((e) => e.path),
    ],

    // Spec R6: per-IP limits (Better Auth enables these in production).
    rateLimit: {
      storage: "secondary-storage",
      customRules: {
        "/email-otp/send-verification-otp": { window: 900, max: 5 },
        "/phone-number/send-otp": { window: 900, max: 5 },
        "/sign-in/email-otp": { window: 300, max: 10 },
        "/phone-number/verify": { window: 300, max: 10 },
      },
    },

    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        // Spec C2: after onboarding, the mobile changes only through the profile's contact change
        // (codes to the old and new number). Onboarding (first number) still passes.
        if (
          ctx.path === "/phone-number/verify" &&
          ctx.request && // a browser request; our own server actions call the API without one
          readBool(ctx.body, "updatePhoneNumber")
        ) {
          const session = await getSessionFromCtx(ctx);
          if (session?.user.phoneNumberVerified) {
            throw new APIError("FORBIDDEN", {
              message:
                "To change your mobile, use Change mobile on your profile.",
            });
          }
        }

        if (ctx.path === "/phone-number/send-otp" && !senders.sms) {
          throw new APIError("BAD_REQUEST", {
            message: "Mobile sign-in isn't available yet. Please use email.",
            code: "SMS_UNAVAILABLE",
          });
        }

        const target = OTP_SEND_PATHS[ctx.path];
        const to = target && readString(ctx.body, target.field);
        if (!target || !to) return;
        try {
          await checkOtpQuota(target.channel, to);
        } catch (error) {
          if (error instanceof RateLimitedError) {
            throw new APIError(
              "TOO_MANY_REQUESTS",
              { message: "Too many codes requested. Please try again later." },
              { "Retry-After": String(error.retryAfterSec) },
            );
          }
          throw error;
        }
      }),
    },

    plugins: [
      emailOTP({
        ...OTP_OPTIONS,
        storeOTP: "hashed",
        sendVerificationOTP: ({ email, otp }) => senders.email.send(email, otp),
      }),
      phoneNumber({
        ...OTP_OPTIONS,
        // Only the normalized "+91XXXXXXXXXX" form, so one phone = one rate-limit counter.
        phoneNumberValidator: (phone) => normalizeIndianMobile(phone) === phone,
        sendOTP: ({ phoneNumber, code }) => {
          // The before hook already refused the request when sms is off.
          if (!senders.sms) throw new Error("SMS is not configured");
          return senders.sms.send(phoneNumber, code);
        },
      }),
      adminPlugin, // still needed: it owns the banned columns and refuses sign-in for banned users
      nextCookies(), // must stay last
    ],
  });
}

export type Auth = ReturnType<typeof makeAuth>;
