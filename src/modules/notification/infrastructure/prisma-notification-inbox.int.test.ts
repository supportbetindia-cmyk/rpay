// The user's inbox reads and mark-read, against the Neon test branch.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createTestUser, resetTables, testDb } from "@/test/test-db";
import { makeNotificationInbox } from "./prisma-notification-inbox";

const { listNotifications, unreadCount, markAllRead } =
  makeNotificationInbox(testDb);

let me: string;
let other: string;
beforeEach(async () => {
  await resetTables();
  me = await createTestUser();
  other = await createTestUser();
});
afterAll(async () => {
  await resetTables();
  await testDb.$disconnect();
});

const seed = (userId: string, n: number, read = false) =>
  testDb.notification.createMany({
    data: Array.from({ length: n }, (_, i) => ({
      userId,
      title: `T${i}`,
      body: "b",
      createdAt: new Date(Date.UTC(2026, 11, 1, 0, i)),
      readAt: read ? new Date() : null,
    })),
  });

describe("listNotifications", () => {
  it("returns only my rows, newest first", async () => {
    await seed(me, 3);
    await seed(other, 2);
    const { items, nextCursor } = await listNotifications(me);
    expect(items.map((n) => n.title)).toEqual(["T2", "T1", "T0"]);
    expect(items.every((n) => n.userId === me)).toBe(true);
    expect(nextCursor).toBeNull();
  });

  it("pages 30 at a time", async () => {
    await seed(me, 35);
    const first = await listNotifications(me);
    expect(first.items).toHaveLength(30);
    const second = await listNotifications(me, first.nextCursor ?? undefined);
    expect(second.items.map((n) => n.title)).toEqual([
      "T4",
      "T3",
      "T2",
      "T1",
      "T0",
    ]);
    expect(second.nextCursor).toBeNull();
  });
});

describe("unreadCount and markAllRead", () => {
  it("counts my unread rows and marks only mine read", async () => {
    await seed(me, 3);
    await seed(me, 2, true);
    await seed(other, 4);
    expect(await unreadCount(me)).toBe(3);

    await markAllRead(me);

    expect(await unreadCount(me)).toBe(0);
    expect(await unreadCount(other)).toBe(4);
  });
});
