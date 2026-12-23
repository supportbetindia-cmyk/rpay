import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { makePrismaUnitOfWork } from "@/lib/unit-of-work";
import { createTestUser, resetTables, testDb } from "@/test/test-db";
import { notify } from "./prisma-notification";

const uow = makePrismaUnitOfWork(testDb);

let userId: string;
beforeEach(async () => {
  await resetTables();
  userId = await createTestUser();
});
afterAll(async () => {
  await resetTables();
  await testDb.$disconnect();
});

describe("notify", () => {
  it("stores an unread notification for the user", async () => {
    await uow.run((tx) =>
      notify(tx, {
        userId,
        title: "RP added",
        body: "500 RP credited",
        href: "/buy/d1",
      }),
    );

    expect(await testDb.notification.findFirstOrThrow()).toMatchObject({
      userId,
      title: "RP added",
      body: "500 RP credited",
      href: "/buy/d1",
      readAt: null,
    });
  });

  it("rolls back with the caller's transaction", async () => {
    await expect(
      uow.run(async (tx) => {
        await notify(tx, { userId, title: "t", body: "b" });
        throw new Error("caller failed");
      }),
    ).rejects.toThrow("caller failed");

    expect(await testDb.notification.count()).toBe(0);
  });
});
