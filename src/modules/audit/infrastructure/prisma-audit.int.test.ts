import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { makePrismaUnitOfWork } from "@/lib/unit-of-work";
import { createTestUser, resetTables, testDb } from "@/test/test-db";
import { record } from "./prisma-audit";

const uow = makePrismaUnitOfWork(testDb);

let actorId: string;
beforeEach(async () => {
  await resetTables();
  actorId = await createTestUser();
});
afterAll(async () => {
  await resetTables();
  await testDb.$disconnect();
});

describe("audit.record", () => {
  it("stores the entry, with bigints as exact strings", async () => {
    await uow.run((tx) =>
      record(tx, {
        actorId,
        action: "deposit.approve",
        entityType: "deposit",
        entityId: "dep_1",
        before: { status: "UNDER_REVIEW" },
        after: { status: "APPROVED", rp: 9_007_199_254_740_993n }, // > Number.MAX_SAFE_INTEGER
        ip: "203.0.113.7",
        userAgent: "test",
      }),
    );

    const row = await testDb.auditLog.findFirstOrThrow();
    expect(row).toMatchObject({
      actorId,
      action: "deposit.approve",
      entityType: "deposit",
      entityId: "dep_1",
      before: { status: "UNDER_REVIEW" },
      after: { status: "APPROVED", rp: "9007199254740993" },
      ip: "203.0.113.7",
    });
  });

  it("rolls back with the caller's transaction", async () => {
    await expect(
      uow.run(async (tx) => {
        await record(tx, {
          actorId,
          action: "x",
          entityType: "t",
          entityId: "1",
        });
        throw new Error("caller failed");
      }),
    ).rejects.toThrow("caller failed");

    expect(await testDb.auditLog.count()).toBe(0);
  });

  it("can't be edited or deleted", async () => {
    await uow.run((tx) =>
      record(tx, { actorId, action: "x", entityType: "t", entityId: "1" }),
    );
    await expect(
      testDb.auditLog.updateMany({ data: { action: "y" } }),
    ).rejects.toThrow(/append-only/);
    await expect(testDb.auditLog.deleteMany()).rejects.toThrow(/append-only/);
  });
});
