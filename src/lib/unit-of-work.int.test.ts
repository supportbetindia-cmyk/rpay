import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createTestUser, resetTables, testDb } from "@/test/test-db";
import { makePrismaUnitOfWork, prismaTx } from "./unit-of-work";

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

const walletExists = async () =>
  (await testDb.wallet.count({ where: { userId } })) === 1;

describe("PrismaUnitOfWork", () => {
  it("commits everything when fn resolves, and returns its result", async () => {
    const result = await uow.run(async (tx) => {
      await prismaTx(tx).wallet.create({ data: { userId } });
      return "done";
    });
    expect(result).toBe("done");
    expect(await walletExists()).toBe(true);
  });

  it("rolls everything back when fn throws, and rethrows", async () => {
    await expect(
      uow.run(async (tx) => {
        await prismaTx(tx).wallet.create({ data: { userId } });
        throw new Error("boom after the write");
      }),
    ).rejects.toThrow("boom after the write");
    expect(await walletExists()).toBe(false);
  });

  it("keeps uncommitted writes invisible outside the transaction", async () => {
    let seenOutside: boolean | undefined;
    await uow.run(async (tx) => {
      await prismaTx(tx).wallet.create({ data: { userId } });
      seenOutside = await walletExists(); // testDb is a separate connection
    });
    expect(seenOutside).toBe(false);
    expect(await walletExists()).toBe(true);
  });
});

describe("test-db guard", () => {
  it.each(["DATABASE_URL", "DIRECT_URL"])(
    "refuses to load when DATABASE_URL_TEST equals %s (dev)",
    async (devVar) => {
      vi.stubEnv("DATABASE_URL_TEST", process.env[devVar] ?? "");
      vi.resetModules(); // re-run the module's top-level guard with the stubbed env
      try {
        await expect(import("@/test/test-db")).rejects.toThrow(
          /Refusing to run/,
        );
      } finally {
        vi.unstubAllEnvs();
      }
    },
  );
});
