export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-6 px-4 py-10 sm:px-6">
      <header className="flex flex-col gap-1">
        <p className="text-2xl font-semibold tracking-tight">RPay</p>
        <p className="text-muted-foreground text-sm">
          Buy and sell RP with UPI
        </p>
      </header>
      <div className="bg-card rounded-xl border p-5 sm:p-6">{children}</div>
      <p className="text-muted-foreground text-center text-xs">
        We&apos;ll never ask for your UPI PIN or bank password.
      </p>
    </main>
  );
}
