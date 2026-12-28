"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowDownLeft, ArrowUpRight, Bell, History, House, UserRound } from "lucide-react";
import { cn } from "@/lib/utils";

const nav = [
  { href: "/dashboard", label: "Home", icon: House },
  { href: "/buy", label: "Buy", icon: ArrowDownLeft },
  { href: "/sell", label: "Sell", icon: ArrowUpRight },
  { href: "/history", label: "History", icon: History },
  { href: "/profile", label: "Profile", icon: UserRound },
] as const;

/** `badge` = the bell's count text ("" when nothing is unread), from the layout. */
export function AppShell({
  children,
  badge,
}: {
  children: React.ReactNode;
  badge: string;
}) {
  const pathname = usePathname();
  const isActive = (href: string) => pathname === href || pathname.startsWith(`${href}/`);
  const bellLabel = badge ? `Notifications, ${badge} unread` : "Notifications";
  const count = badge && (
    <span className="rounded-full bg-primary px-1.5 text-[10px] leading-4 font-medium text-primary-foreground tabular-nums">
      {badge}
    </span>
  );

  return (
    // .wallet switches this subtree to the wallet tokens in globals.css (admin keeps :root).
    <div className="wallet bg-background text-foreground flex flex-1">
      {/* Desktop: left rail */}
      <aside className="hidden w-56 shrink-0 border-r bg-card md:flex md:flex-col">
        <div className="px-5 py-5 text-lg font-semibold tracking-tight">RPay</div>
        <nav aria-label="Main" className="flex flex-col gap-1 px-3">
          {nav.map(({ href, label, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              aria-current={isActive(href) ? "page" : undefined}
              className={cn(
                "flex items-center gap-3 rounded-md px-3 py-2 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground",
                isActive(href) && "bg-muted font-medium text-foreground",
              )}
            >
              <Icon className="size-4" aria-hidden />
              {label}
            </Link>
          ))}
          <Link
            href="/notifications"
            aria-label={bellLabel}
            aria-current={isActive("/notifications") ? "page" : undefined}
            className={cn(
              "flex items-center gap-3 rounded-md px-3 py-2 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground",
              isActive("/notifications") && "bg-muted font-medium text-foreground",
            )}
          >
            <Bell className="size-4" aria-hidden />
            Notifications
            {count && <span className="ml-auto">{count}</span>}
          </Link>
        </nav>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile: top bar with the bell (the bottom tabs are full) */}
        <header className="bg-background sticky top-0 z-10 flex h-14 items-center justify-between px-4 md:hidden">
          <span className="text-lg font-semibold tracking-tight">RPay</span>
          <Link
            href="/notifications"
            aria-label={bellLabel}
            className="relative -mr-2 flex size-10 items-center justify-center rounded-md text-muted-foreground hover:text-foreground"
          >
            <Bell className="size-5" aria-hidden />
            {count && <span className="absolute top-1 right-0.5">{count}</span>}
          </Link>
        </header>

        {/* Bottom padding keeps content clear of the mobile tab bar */}
        <main className="min-w-0 flex-1 px-4 pt-6 pb-24 md:px-8 md:pb-8">{children}</main>
      </div>

      {/* Mobile: bottom tabs */}
      <nav
        aria-label="Main"
        className="fixed inset-x-0 bottom-0 z-10 grid grid-cols-5 border-t bg-card pb-[env(safe-area-inset-bottom)] md:hidden"
      >
        {nav.map(({ href, label, icon: Icon }) => (
          <Link
            key={href}
            href={href}
            aria-current={isActive(href) ? "page" : undefined}
            className={cn(
              "flex flex-col items-center gap-1 pt-2 pb-2.5 text-[11px] text-muted-foreground transition-colors duration-150",
              isActive(href) && "font-medium text-primary",
            )}
          >
            <Icon className="size-5" aria-hidden />
            {label}
          </Link>
        ))}
      </nav>
    </div>
  );
}
