import { AppShell } from "@/components/app-shell";
import { requireUser } from "@/modules/auth";
import { badgeText, unreadCount } from "@/modules/notification";

// Auth gating needs the request before anything renders, so there is no static shell to show first.
export const instant = false;

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await requireUser();
  // ponytail: layouts don't re-render on client navigation, so the count refreshes on a full
  // load or after opening Notifications. Poll if it ever needs to be live.
  const badge = badgeText(await unreadCount(user.id));
  return <AppShell badge={badge}>{children}</AppShell>;
}
