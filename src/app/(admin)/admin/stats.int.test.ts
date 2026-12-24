// The admin home's four reads (one per module), against the Neon test branch.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { makeDepositQueries } from "@/modules/deposit/infrastructure/prisma-deposit-queries";
import { makeUserQueries } from "@/modules/user/infrastructure/prisma-user-queries";
import { makeWalletQueries } from "@/modules/wallet/infrastructure/prisma-wallet-queries";
import { makeWithdrawalQueries } from "@/modules/withdrawal/infrastructure/prisma-withdrawal-queries";
import { createTestUser, resetTables, testDb } from "@/test/test-db";

const { depositStats } = makeDepositQueries(testDb);
const { withdrawalStats } = makeWithdrawalQueries(testDb);
const { walletTotals } = makeWalletQueries(testDb);
const { countUsers } = makeUserQueries(testDb);

const now = new Date("2026-12-23T05:00:00.000Z"); // 10:30 IST; today began 2026-12-22T18:30Z
const TODAY = new Date("2026-12-22T18:31:00.000Z"); // 00:01 IST today
const YESTERDAY = new Date("2026-12-22T18:29:00.000Z"); // 23:59 IST yesterday: in 7 days, not today
const EARLY_DEC = new Date("2026-12-10T06:00:00.000Z"); // in 30 days, not 7
const NOVEMBER = new Date("2026-11-01T06:00:00.000Z"); // outside every window
const hoursAgo = (h: number) => new Date(now.getTime() - h * 3_600_000);

let seq = 0;
let upiAccountId: string;
beforeEach(async () => {
  await resetTables();
  upiAccountId = (
    await testDb.upiAccount.create({
      data: { upiId: "stats@nopsp", payeeName: "S", dailyCapPaise: 10n ** 9n },
    })
  ).id;
});
afterAll(async () => {
  await resetTables();
  await testDb.$disconnect();
});

async function deposit(
  status: "UNDER_REVIEW" | "APPROVED" | "REJECTED",
  inrPaise: bigint,
  reviewedAt: Date | null = null,
) {
  await testDb.deposit.create({
    data: {
      reference: `RPST${String(++seq).padStart(6, "0")}`,
      userId: await createTestUser(),
      status,
      rpAmount: inrPaise / 100n,
      inrPaise,
      rate: "1.0000",
      upiAccountId,
      utr: String(100_000_000_000 + seq),
      reviewedAt,
      rejectReason: status === "REJECTED" ? "no" : null,
      expiresAt: now,
    },
  });
}

async function sell(
  status: "PENDING" | "PROCESSING" | "PAID" | "REJECTED",
  inrPaise: bigint,
  { paidAt, createdAt }: { paidAt?: Date; createdAt?: Date } = {},
) {
  const userId = await createTestUser(); // one open sell per user
  const pm = await testDb.payoutMethod.create({
    data: {
      userId,
      type: "UPI",
      holderName: "S",
      upiId: `s${++seq}@nopsp`,
      accountHash: `h${seq}`,
      usableAfter: now,
    },
  });
  await testDb.withdrawal.create({
    data: {
      reference: `WDST${String(seq).padStart(6, "0")}`,
      userId,
      status,
      rpAmount: inrPaise / 100n,
      inrPaise,
      rate: "1.0000",
      payoutMethodId: pm.id,
      payoutSnapshot: { type: "UPI", holderName: "S", upiId: "s@nopsp" },
      claimedById: status === "PROCESSING" || status === "PAID" ? userId : null,
      payoutRef: status === "PAID" ? `REF${seq}AB` : null,
      rejectReason: status === "REJECTED" ? "no" : null,
      paidAt: paidAt ?? null,
      ...(createdAt && { createdAt }),
    },
  });
}

describe("depositStats", () => {
  it("counts buys to check and sums approved buys by IST window", async () => {
    await deposit("APPROVED", 100_00n, TODAY);
    await deposit("APPROVED", 200_00n, YESTERDAY);
    await deposit("APPROVED", 400_00n, EARLY_DEC);
    await deposit("APPROVED", 800_00n, NOVEMBER);
    await deposit("REJECTED", 1600_00n, TODAY); // never counted
    await deposit("UNDER_REVIEW", 50_00n);
    await deposit("UNDER_REVIEW", 50_00n);

    expect(await depositStats(now)).toEqual({
      underReview: 2,
      inPaise: { today: 100_00n, week: 300_00n, month: 700_00n },
    });
  });

  it("is all zeros with no data", async () => {
    expect(await depositStats(now)).toEqual({
      underReview: 0,
      inPaise: { today: 0n, week: 0n, month: 0n },
    });
  });
});

describe("withdrawalStats", () => {
  it("counts open sells, late ones, and sums paid sells by IST window", async () => {
    await sell("PAID", 100_00n, { paidAt: TODAY });
    await sell("PAID", 200_00n, { paidAt: YESTERDAY });
    await sell("PAID", 400_00n, { paidAt: EARLY_DEC });
    await sell("PAID", 800_00n, { paidAt: NOVEMBER });
    await sell("REJECTED", 1600_00n, { createdAt: hoursAgo(48) }); // closed: not late, not paid
    await sell("PENDING", 10_00n, { createdAt: hoursAgo(1) });
    await sell("PENDING", 10_00n, { createdAt: hoursAgo(25) }); // late
    await sell("PROCESSING", 10_00n, { createdAt: hoursAgo(30) }); // late

    expect(await withdrawalStats(now)).toEqual({
      pending: 2,
      processing: 1,
      overdue: 2,
      outPaise: { today: 100_00n, week: 300_00n, month: 700_00n },
    });
  });
});

describe("walletTotals and countUsers", () => {
  // The test branch also holds a few non-test users, so compare against a baseline.
  it("sums wallets exactly, past the safe-integer limit", async () => {
    const before = await walletTotals();
    const big = 9_007_199_254_740_993n; // > Number.MAX_SAFE_INTEGER
    for (const [availableRp, lockedRp] of [
      [big, 5n],
      [7n, 0n],
    ])
      await testDb.wallet.create({
        data: { userId: await createTestUser(), availableRp, lockedRp },
      });

    expect(await walletTotals()).toEqual({
      availableRp: before.availableRp + big + 7n,
      lockedRp: before.lockedRp + 5n,
    });
  });

  it("counts users and suspended users", async () => {
    const before = await countUsers();
    const [a] = [
      await createTestUser(),
      await createTestUser(),
      await createTestUser(),
    ];
    await testDb.user.update({ where: { id: a }, data: { banned: true } });

    expect(await countUsers()).toEqual({
      total: before.total + 3,
      suspended: before.suspended + 1,
    });
  });
});
