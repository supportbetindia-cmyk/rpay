"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { authClient } from "../auth-client";
import { authErrorMessage } from "../messages";
import { mobileSchema, nameSchema } from "../schema";
import { FieldError, formatMobile, MobileInput, StepLabel } from "./fields";
import { OtpStep } from "./otp-step";
import { SignOutButton } from "./sign-out-button";

const onboardingSchema = z.object({ name: nameSchema, phone: mobileSchema });

export function OnboardingForm({
  email,
  defaultName,
}: {
  email: string;
  defaultName: string;
}) {
  const router = useRouter();
  const [phone, setPhone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const form = useForm({
    resolver: zodResolver(onboardingSchema),
    defaultValues: { name: defaultName, phone: "" },
  });
  const { errors, isSubmitting } = form.formState;

  async function sendCode(to: string): Promise<string | null> {
    const { error } = await authClient.phoneNumber.sendOtp({ phoneNumber: to });
    return error ? authErrorMessage(error) : null;
  }

  if (phone) {
    return (
      <OtpStep
        sentTo={formatMobile(phone)}
        backLabel="Change number"
        step="Step 3 of 3 · Verify your mobile"
        onBack={() => setPhone(null)}
        onResend={() => sendCode(phone)}
        onVerify={async (code) => {
          const { error } = await authClient.phoneNumber.verify({
            phoneNumber: phone,
            code,
            updatePhoneNumber: true,
          });
          if (error) return authErrorMessage(error);
          router.replace("/dashboard");
          return null;
        }}
      />
    );
  }

  return (
    <form
      noValidate
      className="flex flex-col gap-6"
      onSubmit={form.handleSubmit(async ({ name, phone }) => {
        const updated = await authClient.updateUser({ name });
        const message = updated.error
          ? authErrorMessage(updated.error)
          : await sendCode(phone);
        setError(message);
        if (!message) setPhone(phone);
      })}
    >
      <div className="flex flex-col gap-1.5">
        <StepLabel>Step 3 of 3 · Your name and mobile</StepLabel>
        <h1 className="text-2xl font-semibold tracking-tight">
          Finish setting up
        </h1>
        <p className="text-muted-foreground text-sm">
          Signed in as{" "}
          <span className="text-foreground font-medium">{email}</span>. Add your
          name and verify your mobile to continue.
        </p>
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="name">Full name</Label>
        <Input
          id="name"
          autoComplete="name"
          className="h-11"
          autoFocus
          aria-invalid={errors.name ? true : undefined}
          {...form.register("name")}
        />
        <FieldError message={errors.name?.message} />
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="phone">Mobile number</Label>
        <MobileInput
          id="phone"
          aria-invalid={errors.phone ? true : undefined}
          {...form.register("phone")}
        />
        <FieldError message={errors.phone?.message ?? error} />
      </div>

      <Button type="submit" className="h-11" disabled={isSubmitting}>
        {isSubmitting ? "Sending code…" : "Send code"}
      </Button>

      <div className="text-muted-foreground text-center text-sm">
        Not you? <SignOutButton variant="link" className="px-1" />
      </div>
    </form>
  );
}
