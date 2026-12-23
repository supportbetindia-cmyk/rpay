import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { RateLimiter } from "@/core/rate-limiter";
import { makePrismaUnitOfWork } from "@/lib/unit-of-work";
import { record } from "@/modules/audit/infrastructure/prisma-audit";
import { createTestUser, resetTables, testDb } from "@/test/test-db";
import { makeSettingsAdmin } from "../application/settings-admin";
import { makePrismaConfig } from "./prisma-config";
import { makePrismaSettingsRepo } from "./prisma-settings-repo";

// Rates and pause switches on real Postgres (Neon test branch). Only the rate limiter is faked.
const settings = makeSettingsAdmin({
  uow: makePrismaUnitOfWork(testDb),
  repo: makePrismaSettingsRepo(),
  audit: record,
  limiter: {
    hit: async () => ({ allowed: true, retryAfterSec: 0 }),
  } satisfies RateLimiter,
});
const { getCurrentRate, isPaused, listRateHistory } = makePrismaConfig(testDb);

let admin: { actorId: string; ip: string; userAgent: string };

beforeEach(async () => {
  await resetTables();
  admin = { actorId: await createTestUser(), ip: "10.0.0.1", userAgent: "int" };
  await testDb.rate.create({
    data: {
      buyRate: "1.0000",
      sellRate: "0.9500",
      createdAt: new Date(Date.now() - 60_000),
    },
  });
});
afterAll(async () => {
  await resetTables();
  await testDb.$disconnect();
});

describe("rates on Postgres", () => {
  it("a change is a new row with an audit row; the current rate and history follow it", async () => {
    const r = await settings.setRate({ ...admin, buy: "1.05", sell: "0.98" });

    expect(await getCurrentRate()).toEqual({
      id: r.id,
      buy: 10_500n,
      sell: 9_800n,
    });
    const history = await listRateHistory();
    expect(
      history.map((h) => [h.buy, h.sell, h.createdByName !== null]),
    ).toEqual([
      [10_500n, 9_800n, true],
      [10_000n, 9_500n, false], // the seed row stays (P5)
    ]);
    const audit = await testDb.auditLog.findFirstOrThrow({
      where: { action: "rate.set" },
    });
    expect(audit).toMatchObject({
      actorId: admin.actorId,
      entityType: "rate",
      entityId: r.id,
      before: { buy: "1.0000", sell: "0.9500" },
      after: { buy: "1.0500", sell: "0.9800" },
    });
  });

  it("two admins saving at once → two rows, two audit rows", async () => {
    await Promise.all([
      settings.setRate({ ...admin, buy: "1.10", sell: "0.90" }),
      settings.setRate({ ...admin, buy: "1.20", sell: "0.80" }),
    ]);
    expect(await testDb.rate.count()).toBe(3);
    expect(await testDb.auditLog.count({ where: { action: "rate.set" } })).toBe(
      2,
    );
  });

  it("the database refuses sell above buy, even without the app (CHECK rate_spread)", async () => {
    await expect(
      testDb.rate.create({ data: { buyRate: "1.0000", sellRate: "1.0001" } }),
    ).rejects.toThrow();
  });
});

describe("pause switches on Postgres", () => {
  it("not paused by default; pause and resume write the row and two audit rows", async () => {
    expect(await isPaused("sell")).toBe(false);

    await settings.setPause({ ...admin, side: "sell", paused: true });
    expect(await isPaused("sell")).toBe(true);
    expect(await isPaused("buy")).toBe(false);

    await settings.setPause({ ...admin, side: "sell", paused: false });
    expect(await isPaused("sell")).toBe(false);
    const audits = await testDb.auditLog.findMany({
      where: { entityType: "app_setting", entityId: "selling_paused" },
      orderBy: { createdAt: "asc" },
    });
    expect(audits.map((a) => [a.action, a.after])).toEqual([
      ["setting.selling_paused", { paused: true }],
      ["setting.selling_paused", { paused: false }],
    ]);
  });

  it("the database refuses an unknown switch (CHECK app_setting_known_key)", async () => {
    await expect(
      testDb.appSetting.create({ data: { key: "buying_pasued", value: true } }),
    ).rejects.toThrow();
  });
});
