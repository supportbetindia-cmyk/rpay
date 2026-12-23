import { UnavailableError } from "@/core/errors";
import { logger } from "@/lib/logger";
import type { OtpSender } from "../application/ports";

const MSG91_OTP_URL = "https://control.msg91.com/api/v5/otp";

type Msg91Config = { authKey: string; templateId: string };

/**
 * Sends our OTP via MSG91's v5 OTP API using a DLT-approved template.
 * Confirm parameter names against MSG91's docs when the account is set up.
 */
export class Msg91Sender implements OtpSender {
  constructor(
    private readonly config: Msg91Config,
    private readonly fetchFn: typeof fetch = fetch,
  ) {}

  async send(to: string, code: string) {
    // Only Indian mobiles: blocks SMS-pumping to premium international numbers.
    if (!/^\+91[6-9]\d{9}$/.test(to)) {
      throw new Error("Msg91Sender only sends to +91 mobile numbers");
    }

    const url = new URL(MSG91_OTP_URL);
    url.searchParams.set("template_id", this.config.templateId);
    url.searchParams.set("mobile", to.slice(1)); // MSG91 wants 91XXXXXXXXXX, no "+"
    url.searchParams.set("otp", code);

    const res = await this.fetchFn(url, {
      method: "POST",
      headers: {
        authkey: this.config.authKey,
        "Content-Type": "application/json",
      },
      body: "{}",
    });
    const body = (await res.json().catch(() => null)) as {
      type?: string;
      message?: string;
    } | null;

    if (!res.ok || body?.type !== "success") {
      // Never log the URL: it contains the OTP.
      logger.error(
        { to, status: res.status, providerMessage: body?.message },
        "MSG91 OTP send failed",
      );
      throw new UnavailableError("SMS OTP delivery failed");
    }
  }
}
