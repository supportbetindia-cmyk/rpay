import { beforeAll, describe, expect, it, vi } from "vitest";

const valid = {
  NODE_ENV: "test",
  DATABASE_URL: "postgresql://u:p@localhost:5432/db",
  REDIS_URL: "redis://localhost:6379",
  BETTER_AUTH_SECRET: "x".repeat(32),
  BETTER_AUTH_URL: "http://localhost:3000",
  EMAIL_FROM: "RPay <no-reply@example.com>",
  FIELD_ENCRYPTION_KEY: Buffer.alloc(32).toString("base64"),
  PAYMENT_MODE: "simulated",
};

// env.ts parses process.env on import, so stub it before importing.
beforeAll(() => {
  for (const [k, v] of Object.entries(valid)) vi.stubEnv(k, v);
});

describe("parseEnv", () => {
  it("accepts a valid env", async () => {
    const { parseEnv } = await import("./env");
    expect(parseEnv(valid).PAYMENT_MODE).toBe("simulated");
  });

  it("rejects any payment mode other than simulated", async () => {
    const { parseEnv } = await import("./env");
    expect(() => parseEnv({ ...valid, PAYMENT_MODE: "live" })).toThrow(
      /PAYMENT_MODE/,
    );
  });

  it("rejects an encryption key that is not 32 bytes", async () => {
    const { parseEnv } = await import("./env");
    const short = Buffer.alloc(16).toString("base64");
    expect(() => parseEnv({ ...valid, FIELD_ENCRYPTION_KEY: short })).toThrow(
      /FIELD_ENCRYPTION_KEY/,
    );
  });

  it("requires provider keys in production", async () => {
    const { parseEnv } = await import("./env");
    expect(() => parseEnv({ ...valid, NODE_ENV: "production" })).toThrow(
      /RESEND_API_KEY/,
    );
  });

  it("starts in production without the MSG91 keys (email-only)", async () => {
    const { parseEnv } = await import("./env");
    const env = parseEnv({
      ...valid,
      NODE_ENV: "production",
      RESEND_API_KEY: "re_x",
    });
    expect(env.MSG91_AUTH_KEY).toBeUndefined();
  });
});
