import Link from "next/link";
import { redirect } from "next/navigation";
import { ForbiddenError } from "@/core/errors";
import { requireRole } from "@/modules/auth";

export const instant = false;

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  try {
    await requireRole("SUPPORT");
  } catch (error) {
    if (error instanceof ForbiddenError) redirect("/dashboard");
    throw error;
  }

  return (
    <div className="flex flex-1 flex-col">
      <header className="bg-card flex items-center justify-between border-b px-4 py-3 md:px-8">
        <div className="flex items-center gap-6">
          <span className="font-semibold tracking-tight">RPay admin</span>
          <nav aria-label="Admin" className="flex gap-4 text-sm">
            <Link href="/admin/deposits" className="font-medium">
              Deposits
            </Link>
            <Link href="/admin/withdrawals" className="font-medium">
              Sells
            </Link>
            <Link href="/admin/users" className="font-medium">
              Users
            </Link>
            <Link href="/admin/upi" className="font-medium">
              UPI IDs
            </Link>
            <Link href="/admin/settings" className="font-medium">
              Settings
            </Link>
          </nav>
        </div>
        <Link
          href="/dashboard"
          className="text-muted-foreground text-sm hover:underline"
        >
          Back to app
        </Link>
      </header>
      <main className="flex-1 px-4 py-6 md:px-8">{children}</main>
    </div>
  );
}
