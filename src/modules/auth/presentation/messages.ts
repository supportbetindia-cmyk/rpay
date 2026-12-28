type AuthError = { status: number; code?: string | undefined };

const BY_CODE = new Map(
  Object.entries({
    OTP_EXPIRED: "That code has expired. Request a new one.",
    TOO_MANY_ATTEMPTS: "Too many wrong tries. Request a new code.",
    BANNED_USER: "This account is suspended. Contact support.",
    PHONE_NUMBER_EXIST: "This number is already linked to another account.",
    INVALID_PHONE_NUMBER: "Enter a valid 10-digit mobile number",
    SMS_UNAVAILABLE: "Mobile sign-in isn't available yet. Please use email.",
  }),
);

// A wrong code and an unregistered number get the same text,
// so the form never reveals whether an account exists (R7).
const WRONG_CODE = "That code didn't work. Check it, or request a new one.";
const WRONG_CODE_CODES = [
  "INVALID_OTP",
  "OTP_NOT_FOUND",
  "PHONE_NUMBER_NOT_EXIST",
];

export function authErrorMessage(error: AuthError): string {
  if (error.status === 429)
    return "Too many attempts. Please wait a few minutes and try again.";
  const code = error.code ?? "";
  if (WRONG_CODE_CODES.includes(code)) return WRONG_CODE;
  return BY_CODE.get(code) ?? "Something went wrong. Please try again.";
}
