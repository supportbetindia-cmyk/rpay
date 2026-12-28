import type Redis from "ioredis";
import { Resend } from "resend";
import type { OtpSender } from "../application/ports";
import { ConsoleSender } from "./console-sender";
import { Msg91Sender } from "./msg91-sender";
import { ResendSender } from "./resend-sender";

export type OtpSenders = { email: OtpSender; sms: OtpSender | null };

type SenderConfig = {
  resendApiKey?: string;
  emailFrom: string;
  msg91AuthKey?: string;
  msg91TemplateId?: string;
};

/**
 * Picks a real provider per channel when its keys are set, otherwise the console sender.
 * In production env.ts requires the Resend key, and ConsoleSender refuses to start anyway.
 * sms is null in production without MSG91 keys: mobile codes are refused until they're added.
 */
export function makeOtpSenders(config: SenderConfig, redis: Redis): OtpSenders {
  const email = config.resendApiKey
    ? new ResendSender(new Resend(config.resendApiKey), config.emailFrom)
    : new ConsoleSender(redis);

  const sms =
    config.msg91AuthKey && config.msg91TemplateId
      ? new Msg91Sender({
          authKey: config.msg91AuthKey,
          templateId: config.msg91TemplateId,
        })
      : process.env.NODE_ENV === "production"
        ? null
        : new ConsoleSender(redis);

  return { email, sms };
}
