import { Input } from "@/components/ui/input";

export function MobileInput(props: React.ComponentProps<"input">) {
  return (
    <div className="relative">
      <span className="text-muted-foreground pointer-events-none absolute inset-y-0 left-3 flex items-center text-base md:text-sm">
        +91
      </span>
      <Input
        type="tel"
        inputMode="numeric"
        autoComplete="tel-national"
        placeholder="98765 43210"
        className="h-11 pl-12"
        {...props}
      />
    </div>
  );
}

export function FieldError({
  message,
}: {
  message?: string | null | undefined;
}) {
  if (!message) return null;
  return (
    <p role="alert" className="text-destructive text-sm">
      {message}
    </p>
  );
}

/** "Step 1 of 3 · Your email": where a new user is in sign-up. */
export function StepLabel({ children }: { children: React.ReactNode }) {
  return <p className="text-primary text-xs font-medium">{children}</p>;
}

export function formatMobile(phone: string): string {
  return phone.replace(/^\+91(\d{5})(\d{5})$/, "+91 $1 $2");
}
