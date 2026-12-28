import { z } from "zod";

const schema = z
  .object({
    NODE_ENV: z
      .enum(["development", "test", "production"])
      .default("development"),
    DATABASE_URL: z.url(),
    REDIS_URL: z.url(),
    BETTER_AUTH_SECRET: z.string().min(32),
    BETTER_AUTH_URL: z.url(),
    MSG91_AUTH_KEY: z.string().optional(),
    MSG91_OTP_TEMPLATE_ID: z.string().optional(),
    RESEND_API_KEY: z.string().optional(),
    EMAIL_FROM: z.string().min(1),
    FIELD_ENCRYPTION_KEY: z
      .base64()
      .refine((k) => Buffer.from(k, "base64").length === 32, {
        message: "must be 32 bytes, base64-encoded",
      }),
    PAYMENT_MODE: z.literal("simulated"),
    SUPER_ADMIN_EMAIL: z.email().optional().or(z.literal("")),
  })
  .superRefine((env, ctx) => {
    // Provider keys are needed by the running server, not by `next build`.
    if (
      env.NODE_ENV !== "production" ||
      process.env.NEXT_PHASE === "phase-production-build"
    )
      return;
    // MSG91 is optional: without it, mobile codes are refused (email-only launch).
    for (const key of ["RESEND_API_KEY"] as const) {
      if (!env[key])
        ctx.addIssue({
          code: "custom",
          path: [key],
          message: "required in production",
        });
    }
  });

export type Env = z.infer<typeof schema>;

export function parseEnv(source: Record<string, string | undefined>): Env {
  const result = schema.safeParse(source);
  if (!result.success) {
    throw new Error(
      `Invalid environment variables:\n${z.prettifyError(result.error)}`,
    );
  }
  return result.data;
}

export const env = parseEnv(process.env);
