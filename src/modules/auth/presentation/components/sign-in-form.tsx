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
import { FieldError, formatMobile, MobileInput } from "./fields";
import { OtpStep } from "./otp-step";

type Channel = "email" | "mobile";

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
  const [channel, setChannel] = useState<Channel>("email");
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
        onVerify={(code) => verify(sentTo, code)}
        onResend={() => send(sentTo)}
        onBack={() => setSentTo(null)}
      />
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1.5">
        <h1 className="text-2xl font-semibold tracking-tight">
          {reauth ? "Confirm it's you" : "Sign in to RPay"}
        </h1>
        <p className="text-muted-foreground text-sm">
          {reauth
            ? "Sign in again to continue."
            : "New here? Continue with email to create an account."}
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

      <IdentifierForm
        key={channel}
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
