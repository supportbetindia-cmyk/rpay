import type Redis from "ioredis";
import { Resend } from "resend";
import type { OtpChannel, OtpSender } from "../application/ports";
import { ConsoleSender } from "./console-sender";
import { Msg91Sender } from "./msg91-sender";
import { ResendSender } from "./resend-sender";

type SenderConfig = {
  resendApiKey?: string;
  emailFrom: string;
  msg91AuthKey?: string;
  msg91TemplateId?: string;
};

/**
 * Picks a real provider per channel when its keys are set, otherwise the console sender.
 * In production env.ts requires the keys, and ConsoleSender refuses to start anyway.
 */
export function makeOtpSenders(
  config: SenderConfig,
  redis: Redis,
): Record<OtpChannel, OtpSender> {
  const email = config.resendApiKey
    ? new ResendSender(new Resend(config.resendApiKey), config.emailFrom)
    : new ConsoleSender(redis);

  const sms =
    config.msg91AuthKey && config.msg91TemplateId
      ? new Msg91Sender({
          authKey: config.msg91AuthKey,
          templateId: config.msg91TemplateId,
        })
      : new ConsoleSender(redis);

  return { email, sms };
}
