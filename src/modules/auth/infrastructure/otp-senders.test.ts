import Redis from "ioredis";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import { ConsoleSender } from "./console-sender";
import { Msg91Sender } from "./msg91-sender";
import { makeOtpSenders } from "./otp-senders";
import { ResendSender } from "./resend-sender";

// lazyConnect: no network; the senders are only constructed, never used.
const redis = new Redis({ lazyConnect: true });
const base = { emailFrom: "RPay <no-reply@example.com>" };

afterEach(() => vi.unstubAllEnvs());
afterAll(() => redis.disconnect());

describe("makeOtpSenders", () => {
  it("uses the console sender for both channels when no keys are set", () => {
    const senders = makeOtpSenders(base, redis);
    expect(senders.email).toBeInstanceOf(ConsoleSender);
    expect(senders.sms).toBeInstanceOf(ConsoleSender);
  });

  it("uses Resend for email when its key is set", () => {
    const senders = makeOtpSenders({ ...base, resendApiKey: "re_test" }, redis);
    expect(senders.email).toBeInstanceOf(ResendSender);
    expect(senders.sms).toBeInstanceOf(ConsoleSender);
  });

  it("uses MSG91 for sms only when both key and template are set", () => {
    const both = makeOtpSenders(
      { ...base, msg91AuthKey: "k", msg91TemplateId: "t" },
      redis,
    );
    expect(both.sms).toBeInstanceOf(Msg91Sender);

    const keyOnly = makeOtpSenders({ ...base, msg91AuthKey: "k" }, redis);
    expect(keyOnly.sms).toBeInstanceOf(ConsoleSender);
  });

  it("treats empty-string keys from .env as missing", () => {
    const senders = makeOtpSenders(
      { ...base, resendApiKey: "", msg91AuthKey: "", msg91TemplateId: "" },
      redis,
    );
    expect(senders.email).toBeInstanceOf(ConsoleSender);
    expect(senders.sms).toBeInstanceOf(ConsoleSender);
  });

  it("refuses to fall back to the console sender in production", () => {
    vi.stubEnv("NODE_ENV", "production");
    expect(() => makeOtpSenders(base, redis)).toThrow(/production/);
  });

  it("turns sms off in production when MSG91 keys are missing", () => {
    vi.stubEnv("NODE_ENV", "production");
    const senders = makeOtpSenders({ ...base, resendApiKey: "re_test" }, redis);
    expect(senders.email).toBeInstanceOf(ResendSender);
    expect(senders.sms).toBeNull();
  });
});
