"use client";

import { REGEXP_ONLY_DIGITS } from "input-otp";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  InputOTP,
  InputOTPGroup,
  InputOTPSlot,
} from "@/components/ui/input-otp";
import { FieldError, StepLabel } from "./fields";

type Props = {
  sentTo: string;
  backLabel: string;
  /** Shown above the heading during sign-up. */
  step?: string;
  // Each returns an error message, or null on success.
  onVerify: (code: string) => Promise<string | null>;
  onResend: () => Promise<string | null>;
  onBack: () => void;
};

export function OtpStep({
  sentTo,
  backLabel,
  step,
  onVerify,
  onResend,
  onBack,
}: Props) {
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function verify(value: string) {
    if (pending || value.length !== 6) return;
    setPending(true);
    setNotice(null);
    const message = await onVerify(value);
    // On success the page navigates away, so stay pending.
    if (message) {
      setError(message);
      setCode("");
      setPending(false);
    }
  }

  async function resend() {
    setPending(true);
    setError(null);
    const message = await onResend();
    setError(message);
    setNotice(message ? null : "New code sent.");
    setCode("");
    setPending(false);
  }

  return (
    <form
      className="flex flex-col gap-6"
      onSubmit={(e) => {
        e.preventDefault();
        void verify(code);
      }}
    >
      <div className="flex flex-col gap-1.5">
        {step && <StepLabel>{step}</StepLabel>}
        <h1 className="text-2xl font-semibold tracking-tight">
          Enter the code
        </h1>
        <p className="text-muted-foreground text-sm">
          We sent a 6-digit code to{" "}
          <span className="text-foreground font-medium">{sentTo}</span>.
        </p>
      </div>

      <div className="flex flex-col gap-2">
        <InputOTP
          maxLength={6}
          pattern={REGEXP_ONLY_DIGITS}
          autoComplete="one-time-code"
          autoFocus
          aria-label="6-digit code"
          aria-invalid={error ? true : undefined}
          value={code}
          onChange={(value) => {
            setCode(value);
            setError(null);
          }}
          onComplete={(value: string) => void verify(value)}
          disabled={pending}
        >
          <InputOTPGroup>
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <InputOTPSlot key={i} index={i} className="size-11 text-lg" />
            ))}
          </InputOTPGroup>
        </InputOTP>
        <FieldError message={error} />
        {notice && (
          <p role="status" className="text-muted-foreground text-sm">
            {notice}
          </p>
        )}
      </div>

      <Button
        type="submit"
        className="h-11"
        disabled={pending || code.length !== 6}
      >
        {pending ? "Checking…" : "Verify"}
      </Button>

      <div className="flex items-center justify-between text-sm">
        <Button
          type="button"
          variant="link"
          className="px-0"
          onClick={onBack}
          disabled={pending}
        >
          {backLabel}
        </Button>
        <Button
          type="button"
          variant="link"
          className="px-0"
          onClick={resend}
          disabled={pending}
        >
          Resend code
        </Button>
      </div>
    </form>
  );
}
