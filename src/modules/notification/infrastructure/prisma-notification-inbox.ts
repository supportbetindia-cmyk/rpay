import type { PrismaClient } from "@/generated/prisma/client";

const PAGE = 30;

/** A user's own notifications (rule N1: every call is scoped to one userId). */
export function makeNotificationInbox(client: PrismaClient) {
  return {
    /** Newest first, 30 a page. `cursor` = the last id of the previous page. */
    async listNotifications(userId: string, cursor?: string) {
      const rows = await client.notification.findMany({
        where: { userId },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: PAGE + 1,
        ...(cursor && { cursor: { id: cursor }, skip: 1 }),
      });
      const items = rows.slice(0, PAGE);
      return {
        items,
        nextCursor: rows.length > PAGE ? (items.at(-1)?.id ?? null) : null,
      };
    },

    /** For the bell; served by the (userId, readAt, createdAt) index. */
    unreadCount: (userId: string) =>
      client.notification.count({ where: { userId, readAt: null } }),

    async markAllRead(userId: string, at = new Date()): Promise<void> {
      await client.notification.updateMany({
        where: { userId, readAt: null },
        data: { readAt: at },
      });
    },
  };
}
