import { UnavailableError } from "@/core/errors";
import { logger } from "@/lib/logger";
import type { OtpSender } from "../application/ports";

/** The slice of the Resend SDK this sender uses; lets tests pass a fake. */
export type EmailClient = {
  emails: {
    send(payload: {
      from: string;
      to: string;
      subject: string;
      text: string;
    }): Promise<{ error: { message: string } | null }>;
  };
};

export class ResendSender implements OtpSender {
  constructor(
    private readonly client: EmailClient,
    private readonly from: string,
  ) {}

  async send(to: string, code: string) {
    // Resend reports failures in `error` instead of throwing, so check it.
    const { error } = await this.client.emails.send({
      from: this.from,
      to,
      subject: "Your RPay verification code",
      text: `Your RPay verification code is ${code}. It expires in 5 minutes. Never share it with anyone.`,
    });

    if (error) {
      logger.error(
        { to, providerMessage: error.message },
        "Resend OTP send failed",
      );
      throw new UnavailableError("Email OTP delivery failed");
    }
  }
}
