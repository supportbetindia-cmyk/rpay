import Link from "next/link";
import { Button } from "@/components/ui/button";
import { requireUser } from "@/modules/auth";
import { listNotifications, NotificationList } from "@/modules/notification";

// Reads the signed-in user's data on every request; there's no static version to show first.
export const instant = false;

export default async function NotificationsPage({
  searchParams,
}: PageProps<"/notifications">) {
  const [user, params] = await Promise.all([requireUser(), searchParams]);
  const cursor =
    typeof params.cursor === "string" && /^[\w-]{1,64}$/.test(params.cursor)
      ? params.cursor
      : undefined;
  const { items, nextCursor } = await listNotifications(user.id, cursor);

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-5">
      <h1 className="text-2xl font-semibold tracking-tight">Notifications</h1>
      {items.length === 0 ? (
        <p className="text-muted-foreground rounded-lg border p-6 text-center text-sm">
          No notifications yet. You&apos;ll see updates on your buys and sells
          here.
        </p>
      ) : (
        <NotificationList key={cursor ?? "first"} items={items} />
      )}
      {nextCursor && (
        <Button asChild variant="outline" className="h-10 self-center">
          <Link href={`/notifications?cursor=${nextCursor}`}>Load more</Link>
        </Button>
      )}
    </div>
  );
}
