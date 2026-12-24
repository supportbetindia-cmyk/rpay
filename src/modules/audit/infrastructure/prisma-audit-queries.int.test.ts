import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createTestUser, resetTables, testDb } from "@/test/test-db";
import { makeAuditQueries } from "./prisma-audit-queries";

const { listAuditLog } = makeAuditQueries(testDb);

let alice: string;
let bob: string;
beforeEach(async () => {
  await resetTables();
  alice = await createTestUser();
  bob = await createTestUser();
  await testDb.user.update({ where: { id: bob }, data: { name: "Bob" } });
});
afterAll(async () => {
  await resetTables();
  await testDb.$disconnect();
});

const at = (min: number) => new Date(Date.UTC(2026, 11, 23, 10, min));

async function seed() {
  await testDb.auditLog.createMany({
    data: [
      {
        actorId: alice,
        action: "deposit.approve",
        entityType: "deposit",
        entityId: "d1",
        createdAt: at(1),
      },
      {
        actorId: bob,
        action: "withdrawal.claim",
        entityType: "withdrawal",
        entityId: "w1",
        createdAt: at(2),
      },
      {
        actorId: alice,
        action: "withdrawal.release",
        entityType: "withdrawal",
        entityId: "w1",
        createdAt: at(3),
      },
      {
        actorId: bob,
        action: "rate.set",
        entityType: "rate",
        entityId: "r1",
        createdAt: at(4),
      },
      {
        actorId: null,
        action: "x",
        entityType: "deposit",
        entityId: "d2",
        createdAt: at(5),
      },
    ],
  });
}

describe("listAuditLog", () => {
  it("lists newest first with the actor's name", async () => {
    await seed();
    const { items, nextCursor } = await listAuditLog();
    expect(items.map((r) => r.action)).toEqual([
      "x",
      "rate.set",
      "withdrawal.release",
      "withdrawal.claim",
      "deposit.approve",
    ]);
    expect(items[0]?.actor).toBeNull();
    expect(items[1]?.actor?.name).toBe("Bob");
    expect(nextCursor).toBeNull();
  });

  it("filters by area, item, person and together", async () => {
    await seed();
    const actions = async (f: Parameters<typeof listAuditLog>[0]) =>
      (await listAuditLog(f)).items.map((r) => r.action);

    expect(await actions({ entityType: "deposit" })).toEqual([
      "x",
      "deposit.approve",
    ]);
    expect(await actions({ entityType: "withdrawal", entityId: "w1" })).toEqual(
      ["withdrawal.release", "withdrawal.claim"],
    );
    expect(await actions({ actorId: bob })).toEqual([
      "rate.set",
      "withdrawal.claim",
    ]);
    expect(
      await actions({
        entityType: "withdrawal",
        entityId: "w1",
        actorId: alice,
      }),
    ).toEqual(["withdrawal.release"]);
  });

  it("pages 50 at a time without repeats, ties broken by id", async () => {
    // All 55 share one timestamp, so only the id tiebreak keeps pages stable.
    await testDb.auditLog.createMany({
      data: Array.from({ length: 55 }, (_, i) => ({
        actorId: alice,
        action: `a${i}`,
        entityType: "user",
        entityId: alice,
        createdAt: at(0),
      })),
    });
    const first = await listAuditLog();
    expect(first.items).toHaveLength(50);
    expect(first.nextCursor).toBe(first.items[49]?.id);

    const second = await listAuditLog({ cursor: first.nextCursor! });
    expect(second.items).toHaveLength(5);
    expect(second.nextCursor).toBeNull();

    const ids = [...first.items, ...second.items].map((r) => r.id);
    expect(new Set(ids).size).toBe(55);
  });
});
