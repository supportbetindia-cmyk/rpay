"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { accountState } from "../../domain/account";
import { authClient } from "../auth-client";
import { authErrorMessage } from "../messages";
import { emailSchema, mobileSchema } from "../schema";
import { FieldError, formatMobile, MobileInput, StepLabel } from "./fields";
import { OtpStep } from "./otp-step";

type Channel = "email" | "mobile";
// Both tabs use the same email-code call: it signs in, or creates the account if it's new.
// Accounts start from email; the mobile is added during onboarding.
type Mode = "sign-in" | "create";

export function SignInForm({
  banned,
  reauth = false,
  next = null,
}: {
  banned: boolean;
  /** Came from "Sign in again" before a sensitive admin action. */
  reauth?: boolean;
  /** Where to go after signing in; already checked by safeNextPath. */
  next?: string | null;
}) {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("sign-in");
  const [channel, setChannel] = useState<Channel>("email");
  const creating = mode === "create" && !reauth;
  const [sentTo, setSentTo] = useState<string | null>(null);

  async function send(to: string): Promise<string | null> {
    const { error } =
      channel === "email"
        ? await authClient.emailOtp.sendVerificationOtp({
            email: to,
            type: "sign-in",
          })
        : await authClient.phoneNumber.sendOtp({ phoneNumber: to });
    return error ? authErrorMessage(error) : null;
  }

  async function verify(to: string, code: string): Promise<string | null> {
    const { data, error } =
      channel === "email"
        ? await authClient.signIn.emailOtp({ email: to, otp: code })
        : await authClient.phoneNumber.verify({ phoneNumber: to, code });
    if (error) return authErrorMessage(error);
    // Go straight to the right page; requireUser() would redirect anyway, at the cost of a round trip.
    router.replace(
      accountState(data.user) === "active"
        ? (next ?? "/dashboard")
        : "/onboarding",
    );
    return null;
  }

  if (sentTo) {
    return (
      <OtpStep
        sentTo={channel === "email" ? sentTo : formatMobile(sentTo)}
        backLabel={channel === "email" ? "Change email" : "Change number"}
        step={creating ? "Step 2 of 3 · Check your email" : undefined}
        onVerify={(code) => verify(sentTo, code)}
        onResend={() => send(sentTo)}
        onBack={() => setSentTo(null)}
      />
    );
  }

  return (
    <div className="flex flex-col gap-6">
      {!reauth && (
        <div
          role="tablist"
          aria-label="Account"
          className="-mt-1 grid grid-cols-2 border-b"
        >
          {(["sign-in", "create"] as const).map((m) => (
            <button
              key={m}
              type="button"
              role="tab"
              aria-selected={mode === m}
              onClick={() => {
                setMode(m);
                if (m === "create") setChannel("email");
              }}
              className={cn(
                "text-muted-foreground -mb-px h-10 border-b-2 border-transparent text-sm font-medium transition-colors",
                mode === m && "border-primary text-foreground",
              )}
            >
              {m === "sign-in" ? "Sign in" : "Create account"}
            </button>
          ))}
        </div>
      )}

      <div className="flex flex-col gap-1.5">
        {creating && <StepLabel>Step 1 of 3 · Your email</StepLabel>}
        <h1 className="text-2xl font-semibold tracking-tight">
          {reauth
            ? "Confirm it's you"
            : creating
              ? "Create your account"
              : "Welcome back"}
        </h1>
        <p className="text-muted-foreground text-sm">
          {reauth
            ? "Sign in again to continue."
            : creating
              ? "We'll send a code to your email. You'll add your mobile next."
              : "Sign in with your email or mobile number."}
        </p>
      </div>

      {banned && (
        <p
          role="alert"
          className="border-destructive/30 text-destructive rounded-lg border px-3 py-2 text-sm"
        >
          This account is suspended. Contact support.
        </p>
      )}

      {!creating && (
        <div
          className="bg-muted grid grid-cols-2 gap-1 rounded-lg p-1"
          role="group"
          aria-label="Sign in with"
        >
          {(["email", "mobile"] as const).map((c) => (
            <button
              key={c}
              type="button"
              aria-pressed={channel === c}
              onClick={() => setChannel(c)}
              className={cn(
                "text-muted-foreground h-9 rounded-md text-sm font-medium transition-colors",
                channel === c && "bg-card text-foreground ring-border ring-1",
              )}
            >
              {c === "email" ? "Email" : "Mobile"}
            </button>
          ))}
        </div>
      )}

      <IdentifierForm
        key={`${mode}-${channel}`}
        channel={channel}
        onSubmit={async (to) => {
          const message = await send(to);
          if (!message) setSentTo(to);
          return message;
        }}
      />
    </div>
  );
}

function IdentifierForm({
  channel,
  onSubmit,
}: {
  channel: Channel;
  onSubmit: (to: string) => Promise<string | null>;
}) {
  const field: z.ZodType<string, string> =
    channel === "email" ? emailSchema : mobileSchema;
  const form = useForm({ resolver: zodResolver(z.object({ value: field })) });
  const [error, setError] = useState<string | null>(null);
  const fieldError = form.formState.errors.value?.message;
  const id = `sign-in-${channel}`;

  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={form.handleSubmit(async ({ value }) =>
        setError(await onSubmit(value)),
      )}
    >
      <div className="flex flex-col gap-2">
        <Label htmlFor={id}>
          {channel === "email" ? "Email" : "Mobile number"}
        </Label>
        {channel === "email" ? (
          <Input
            id={id}
            type="email"
            inputMode="email"
            autoComplete="email"
            placeholder="you@example.com"
            className="h-11"
            autoFocus
            aria-invalid={fieldError ? true : undefined}
            {...form.register("value")}
          />
        ) : (
          <MobileInput
            id={id}
            autoFocus
            aria-invalid={fieldError ? true : undefined}
            {...form.register("value")}
          />
        )}
        <FieldError message={fieldError ?? error} />
      </div>
      <Button
        type="submit"
        className="h-11"
        disabled={form.formState.isSubmitting}
      >
        {form.formState.isSubmitting ? "Sending code…" : "Continue"}
      </Button>
    </form>
  );
}
