"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { DateTime } from "@/components/date-time";
import { markAllReadAction } from "../actions";

export type NotificationItem = {
  id: string;
  title: string;
  body: string;
  href: string | null;
  readAt: Date | null;
  createdAt: Date;
};

/**
 * Marks everything read once on open, then refreshes so the bell clears. The dots come from
 * what was unread when the page opened, so they stay after the refresh.
 */
export function NotificationList({ items }: { items: NotificationItem[] }) {
  const router = useRouter();
  const [fresh] = useState(
    () => new Set(items.filter((n) => !n.readAt).map((n) => n.id)),
  );

  useEffect(() => {
    if (fresh.size === 0) return;
    void markAllReadAction({}).then(() => router.refresh());
  }, [fresh, router]);

  return (
    <ul className="divide-y rounded-lg border">
      {items.map((n) => {
        const body = (
          <div className="flex gap-3">
            <span
              aria-hidden
              className={`mt-1.5 size-2 shrink-0 rounded-full ${fresh.has(n.id) ? "bg-primary" : "bg-transparent"}`}
            />
            <div className="min-w-0">
              <p className="text-sm font-medium">
                {n.title}
                {fresh.has(n.id) && <span className="sr-only"> (new)</span>}
              </p>
              <p className="text-muted-foreground text-sm">{n.body}</p>
              <p className="text-muted-foreground mt-1 text-xs">
                <DateTime value={n.createdAt} />
              </p>
            </div>
          </div>
        );
        return (
          <li key={n.id}>
            {n.href ? (
              <Link
                href={n.href}
                className="hover:bg-muted/50 block px-4 py-3 transition-colors"
              >
                {body}
              </Link>
            ) : (
              <div className="px-4 py-3">{body}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
