import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { UnavailableError } from "@/core/errors";
import { makePrismaUnitOfWork } from "@/lib/unit-of-work";
import { resetTables, testDb } from "@/test/test-db";
import { makePrismaConfig } from "./prisma-config";

const config = makePrismaConfig(testDb);
const uow = makePrismaUnitOfWork(testDb);

beforeEach(resetTables);
afterAll(async () => {
  await resetTables();
  await testDb.$disconnect();
});

describe("getCurrentRate", () => {
  it("throws UnavailableError when no rate exists", async () => {
    await expect(config.getCurrentRate()).rejects.toThrow(UnavailableError);
  });

  it("returns the newest row as exact bigints, outside and inside a transaction", async () => {
    await testDb.rate.create({
      data: {
        buyRate: "1.0000",
        sellRate: "0.9500",
        createdAt: new Date("2026-01-01"),
      },
    });
    const latest = await testDb.rate.create({
      data: { buyRate: "1.0525", sellRate: "0.9875" },
    });

    const expected = { id: latest.id, buy: 10_525n, sell: 9_875n };
    expect(await config.getCurrentRate()).toEqual(expected);
    expect(await uow.run((tx) => config.getCurrentRate(tx))).toEqual(expected);
  });
});

describe("listActiveUpiAccounts", () => {
  it("returns only active accounts, oldest first", async () => {
    const base = { payeeName: "Test", dailyCapPaise: 1_000_000n };
    await testDb.upiAccount.createMany({
      data: [
        { ...base, upiId: "a@nopsp", createdAt: new Date("2026-01-01") },
        { ...base, upiId: "off@nopsp", active: false },
        { ...base, upiId: "b@nopsp", createdAt: new Date("2026-01-02") },
      ],
    });

    const accounts = await config.listActiveUpiAccounts();

    expect(accounts.map((a) => a.upiId)).toEqual(["a@nopsp", "b@nopsp"]);
    expect(accounts[0]).toEqual({
      id: expect.any(String),
      upiId: "a@nopsp",
      payeeName: "Test",
      dailyCapPaise: 1_000_000n,
    });
  });
});
