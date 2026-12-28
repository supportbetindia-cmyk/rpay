import type { Viewport } from "next";

// Matches the wallet background so the phone's browser bar blends in.
export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f2f2f7" },
    { media: "(prefers-color-scheme: dark)", color: "#000000" },
  ],
};

// .wallet puts sign-in on the same tokens as the app (globals.css).
export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="wallet bg-background text-foreground flex flex-1 flex-col">
      <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-6 px-4 py-10 sm:px-6">
        <header className="flex flex-col gap-1">
          <p className="text-3xl font-bold tracking-tight">RPay</p>
          <p className="text-muted-foreground text-sm">
            Buy and sell RP with UPI
          </p>
        </header>
        <div className="bg-card rounded-2xl border p-5 sm:p-6">{children}</div>
        <p className="text-muted-foreground text-center text-xs">
          We&apos;ll never ask for your UPI PIN or bank password.
        </p>
      </main>
    </div>
  );
}
