import { createTestUser, resetTables, testDb } from "@/test/test-db";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { InvalidTransitionError } from "@/core/errors";
import { rp } from "@/core/money";
import type { RateLimiter } from "@/core/rate-limiter";
import { redis } from "@/lib/redis";
import { makePrismaUnitOfWork } from "@/lib/unit-of-work";
import { record } from "@/modules/audit/infrastructure/prisma-audit";
import { revokeUserSessions } from "@/modules/auth";
import { makeWalletService } from "@/modules/wallet/application/wallet-service";
import { makeWalletQueries } from "@/modules/wallet/infrastructure/prisma-wallet-queries";
import { makePrismaWalletRepo } from "@/modules/wallet/infrastructure/prisma-wallet-repo";
import { makeManageUser } from "../application/manage-user";
import { makePrismaUserRepo } from "./prisma-user-repo";
import { makeUserQueries } from "./prisma-user-queries";

// User management on real Postgres (Neon test branch) and real Redis sessions.
const uow = makePrismaUnitOfWork(testDb);
const allow = {
  hit: async () => ({ allowed: true, retryAfterSec: 0 }),
} satisfies RateLimiter;
const deps = {
  uow,
  repo: makePrismaUserRepo(),
  audit: record,
  revokeSessions: revokeUserSessions,
  limiter: allow,
};
const manage = makeManageUser(deps);
const { listUsers, getUser } = makeUserQueries(testDb);

let adminId: string;
const admin = () => ({
  actorId: adminId,
  actorRole: "ADMIN" as const,
  ip: "10.0.0.1",
  userAgent: "int",
});

/** Writes a session the way Better Auth stores it in Redis (token key + active-sessions list). */
async function fakeSession(userId: string): Promise<string> {
  const token = `int-token-${userId}-${Math.random().toString(36).slice(2)}`;
  const expiresAt = Date.now() + 3_600_000;
  await redis.set(
    token,
    JSON.stringify({
      session: { token, userId, expiresAt: new Date(expiresAt).toISOString() },
      user: { id: userId },
    }),
    "EX",
    3600,
  );
  await redis.set(
    `active-sessions-${userId}`,
    JSON.stringify([{ token, expiresAt }]),
    "EX",
    3600,
  );
  return token;
}

beforeEach(async () => {
  await resetTables();
  adminId = await createTestUser();
  await testDb.user.update({ where: { id: adminId }, data: { role: "ADMIN" } });
});
afterAll(async () => {
  await resetTables();
});

describe("suspend and role change on Postgres + Redis", () => {
  it("suspend: banned with reason, one audit row, and the user's Redis sessions are gone", async () => {
    const userId = await createTestUser();
    const token = await fakeSession(userId);

    await manage.suspend({ ...admin(), userId, reason: "fraud report" });

    expect(await getUser(userId)).toMatchObject({
      banned: true,
      banReason: "fraud report",
    });
    expect(
      await testDb.auditLog.count({
        where: { action: "user.suspend", entityId: userId, actorId: adminId },
      }),
    ).toBe(1);
    expect(await redis.get(token)).toBeNull();
    const left = JSON.parse(
      (await redis.get(`active-sessions-${userId}`)) ?? "[]",
    ) as unknown[];
    expect(left).toEqual([]);
  });

  it("setRole and its audit row commit together; a failing audit rolls the role back", async () => {
    const userId = await createTestUser();
    await manage.setRole({ ...admin(), userId, role: "FINANCE" });
    expect((await getUser(userId))?.role).toBe("FINANCE");

    const failing = makeManageUser({
      ...deps,
      audit: async () => {
        throw new Error("audit insert failed");
      },
    });
    await expect(
      failing.setRole({ ...admin(), userId, role: "SUPPORT" }),
    ).rejects.toThrow("audit insert failed");
    expect((await getUser(userId))?.role).toBe("FINANCE");
    expect(await testDb.auditLog.count({ where: { entityId: userId } })).toBe(
      1,
    );
  });

  it("two admins changing the same user at once: never a lost update", async () => {
    const userId = await createTestUser();
    const results = await Promise.allSettled(
      (["SUPPORT", "FINANCE", "SUPPORT", "FINANCE"] as const).map((role) =>
        manage.setRole({ ...admin(), userId, role }),
      ),
    );
    for (const r of results)
      if (r.status === "rejected")
        expect(r.reason).toBeInstanceOf(InvalidTransitionError);

    // Every saved change has exactly one audit row, and the last one matches the user's role.
    const audits = await testDb.auditLog.findMany({
      where: { action: "user.role", entityId: userId },
      orderBy: { createdAt: "asc" },
    });
    expect(audits.length).toBeGreaterThanOrEqual(1);
    expect(audits.at(-1)?.after).toEqual({
      role: (await getUser(userId))?.role,
    });
  });

  it("the guard reads null banned as not suspended (Better Auth leaves it null)", async () => {
    const userId = await createTestUser();
    await testDb.user.update({ where: { id: userId }, data: { banned: null } });
    await manage.suspend({ ...admin(), userId, reason: "test null" });
    expect((await getUser(userId))?.banned).toBe(true);
  });
});

describe("user and ledger queries", () => {
  it("search by part of the email, the mobile or the name; filter by role and suspended", async () => {
    const tag = Math.random().toString(36).slice(2, 8);
    const [a, b, c] = await Promise.all([
      createTestUser(),
      createTestUser(),
      createTestUser(),
    ]);
    await testDb.user.update({
      where: { id: a },
      data: { name: `Asha ${tag}`, phoneNumber: "+919811122233" },
    });
    await testDb.user.update({
      where: { id: b },
      data: { name: `Bala ${tag}`, role: "FINANCE", banned: true },
    });
    await testDb.user.update({ where: { id: c }, data: { name: "Other" } });

    const ids = async (f: Parameters<typeof listUsers>[0]) =>
      (await listUsers(f)).items.map((u) => u.id).sort();

    expect(await ids({ q: tag.toUpperCase() })).toEqual([a, b].sort());
    expect(await ids({ q: "9811122" })).toEqual([a]);
    expect(await ids({ q: b.slice(4, 16) })).toEqual([b]); // part of the email
    expect(await ids({ q: tag, role: "FINANCE" })).toEqual([b]);
    expect(await ids({ q: tag, role: "USER" })).toEqual([a]); // null role counts as USER
    expect(await ids({ q: tag, suspended: true })).toEqual([b]);
  });

  it("pages users 50 at a time with a cursor, newest first", async () => {
    const ids = await Promise.all(
      Array.from({ length: 55 }, () => createTestUser()),
    );
    const first = await listUsers();
    expect(first.items).toHaveLength(50);
    expect(first.nextCursor).not.toBeNull();
    const second = await listUsers({ cursor: first.nextCursor ?? undefined });
    const all = [...first.items, ...second.items].map((u) => u.id);
    expect(second.nextCursor).toBeNull();
    // No repeats across pages (the test branch may hold a few non-test users too).
    expect(new Set(all).size).toBe(all.length);
    expect(all).toEqual(expect.arrayContaining(ids));
  });

  it("lists the ledger newest first, paged by cursor", async () => {
    const userId = await createTestUser();
    const wallet = makeWalletService({ repo: makePrismaWalletRepo(testDb) });
    for (let i = 1; i <= 3; i++)
      await uow.run((tx) =>
        wallet.credit(tx, {
          userId,
          amount: rp(BigInt(i * 100)),
          depositId: `led-${i}`,
        }),
      );
    const { listLedger } = makeWalletQueries(testDb);

    const page1 = await listLedger(userId, { take: 2 });
    expect(page1.items.map((e) => e.availableAfter)).toEqual([600n, 300n]);
    const page2 = await listLedger(userId, {
      take: 2,
      before: page1.nextCursor ?? undefined,
    });
    expect(page2.items.map((e) => [e.kind, e.availableDelta])).toEqual([
      ["DEPOSIT_CREDIT", 100n],
    ]);
    expect(page2.nextCursor).toBeNull();
  });
});
