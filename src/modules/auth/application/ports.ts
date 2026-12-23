export type OtpChannel = "sms" | "email";

// `to` is an email address, or for sms the normalized "+91XXXXXXXXXX"
// (Better Auth's phoneNumberValidator guarantees it). Throws on delivery failure.
export interface OtpSender {
  send(to: string, code: string): Promise<void>;
}
