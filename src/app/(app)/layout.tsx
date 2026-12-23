import { AppShell } from "@/components/app-shell";
import { requireUser } from "@/modules/auth";

// Auth gating needs the request before anything renders, so there is no static shell to show first.
export const instant = false;

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await requireUser();
  return <AppShell>{children}</AppShell>;
}
