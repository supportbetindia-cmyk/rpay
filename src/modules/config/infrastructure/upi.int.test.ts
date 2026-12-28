import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { ConflictError } from "@/core/errors";
import type { RateLimiter } from "@/core/rate-limiter";
import { makePrismaUnitOfWork } from "@/lib/unit-of-work";
import { record } from "@/modules/audit/infrastructure/prisma-audit";
import { createTestUser, resetTables, testDb } from "@/test/test-db";
import { makeUpiAdmin } from "../application/upi-admin";
import { makePrismaUpiRepo } from "./prisma-upi-repo";
import { makePrismaConfig } from "./prisma-config";

// The admin UPI actions on real Postgres (Neon test branch). Only the rate limiter is faked.
const deps = {
  uow: makePrismaUnitOfWork(testDb),
  repo: makePrismaUpiRepo(),
  audit: record,
  limiter: {
    hit: async () => ({ allowed: true, retryAfterSec: 0 }),
  } satisfies RateLimiter,
};
const upi = makeUpiAdmin(deps);
const { listUpiAccounts, listActiveUpiAccounts, listRemovedUpiAccounts } =
  makePrismaConfig(testDb);

let admin: { actorId: string; ip: string; userAgent: string };
const valid = () => ({
  ...admin,
  upiId: "myshop@okaxis",
  payeeName: "My Shop",
  dailyCapPaise: 5_000_000n,
});

beforeEach(async () => {
  await resetTables();
  admin = { actorId: await createTestUser(), ip: "10.0.0.1", userAgent: "int" };
});
afterAll(async () => {
  await resetTables();
  await testDb.$disconnect();
});

describe("admin UPI actions on Postgres", () => {
  it("add, switch off and change the limit: row and three audit rows are saved", async () => {
    const { id } = await upi.add(valid());
    await upi.setActive({ ...admin, id, active: false });
    await upi.setCap({ ...admin, id, dailyCapPaise: 2_000_000n });

    expect(
      await testDb.upiAccount.findUniqueOrThrow({ where: { id } }),
    ).toMatchObject({
      upiId: "myshop@okaxis",
      active: false,
      dailyCapPaise: 2_000_000n,
    });
    const audits = await testDb.auditLog.findMany({
      where: { entityType: "upi_account", entityId: id },
      orderBy: { createdAt: "asc" },
    });
    expect(audits.map((a) => [a.action, a.before, a.after])).toEqual([
      [
        "upi.add",
        null,
        {
          upiId: "myshop@okaxis",
          payeeName: "My Shop",
          dailyCapPaise: "5000000",
          active: true,
        },
      ],
      ["upi.disable", { active: true }, { active: false }],
      ["upi.cap", { dailyCapPaise: "5000000" }, { dailyCapPaise: "2000000" }],
    ]);
    expect(
      audits.every((a) => a.actorId === admin.actorId && a.ip === "10.0.0.1"),
    ).toBe(true);
  });

  it("refuses the same UPI ID in different case, leaving one row and one audit row", async () => {
    await upi.add(valid());

    await expect(
      upi.add({ ...valid(), upiId: "MYSHOP@okaxis" }),
    ).rejects.toThrow(
      new ConflictError("This UPI ID is already added. Switch it on instead."),
    );
    expect(await testDb.upiAccount.count()).toBe(1);
    expect(await testDb.auditLog.count()).toBe(1);
  });

  it("is all-or-nothing: if the audit row fails, the limit change is undone", async () => {
    const { id } = await upi.add(valid());
    const failing = makeUpiAdmin({
      ...deps,
      audit: async () => {
        throw new Error("audit insert failed");
      },
    });

    await expect(
      failing.setCap({ ...admin, id, dailyCapPaise: 2_000_000n }),
    ).rejects.toThrow("audit insert failed");
    expect(
      (await testDb.upiAccount.findUniqueOrThrow({ where: { id } }))
        .dailyCapPaise,
    ).toBe(5_000_000n);
  });

  it("remove hides the ID from the admin list and from new orders; the DB keeps it off", async () => {
    const gone = await upi.add(valid());
    const kept = await upi.add({ ...valid(), upiId: "kept@ybl" });
    await upi.setActive({ ...admin, id: gone.id, active: false });
    await upi.remove({ ...admin, id: gone.id });

    expect((await listUpiAccounts()).map((a) => a.upiId)).toEqual(["kept@ybl"]);
    expect((await listActiveUpiAccounts()).map((a) => a.id)).toEqual([kept.id]);
    expect(
      await testDb.auditLog.count({
        where: { entityId: gone.id, action: "upi.remove" },
      }),
    ).toBe(1);

    // Re-adding it is refused with its own message.
    await expect(upi.add(valid())).rejects.toThrow(
      new ConflictError(
        "This UPI ID was removed earlier. Restore it from the Removed list.",
      ),
    );
    // Below the app: CHECK upi_account_removed_is_off.
    await expect(
      testDb.upiAccount.update({
        where: { id: gone.id },
        data: { active: true },
      }),
    ).rejects.toThrow(/upi_account_removed_is_off/);
  });

  it("restore brings a removed ID back to the admin list, off, and it can be switched on", async () => {
    const a = await upi.add(valid());
    await upi.setActive({ ...admin, id: a.id, active: false });
    await upi.remove({ ...admin, id: a.id });
    expect((await listRemovedUpiAccounts()).map((r) => r.id)).toEqual([a.id]);

    await upi.restore({ ...admin, id: a.id });

    expect(await listRemovedUpiAccounts()).toEqual([]);
    expect((await listUpiAccounts()).map((r) => [r.id, r.active])).toEqual([
      [a.id, false],
    ]);
    await upi.setActive({ ...admin, id: a.id, active: true });
    expect((await listActiveUpiAccounts()).map((r) => r.id)).toEqual([a.id]);
    expect(
      await testDb.auditLog.count({
        where: { entityId: a.id, action: "upi.restore" },
      }),
    ).toBe(1);
  });

  it("listUpiAccounts returns IDs that are on and off, oldest first", async () => {
    const first = await upi.add(valid());
    const second = await upi.add({ ...valid(), upiId: "second@ybl" });
    await upi.setActive({ ...admin, id: first.id, active: false });

    expect((await listUpiAccounts()).map((a) => [a.upiId, a.active])).toEqual([
      ["myshop@okaxis", false],
      ["second@ybl", true],
    ]);
    expect(second.active).toBe(true);
  });
});
