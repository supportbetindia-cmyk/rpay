import type { DepositStatus } from "../application/ports";
import type { PrismaClient } from "@/generated/prisma/client";
import { istDayStart, statWindows } from "@/core/time";
import { COUNTED, toDeposit } from "./prisma-deposit-repo";

const PAGE = 50;

/** Plain reads for pages. No business logic, so no use case or port (spec section 3). */
export function makeDepositQueries(client: PrismaClient) {
  return {
    /** The user's own order with where to pay, or null (someone else's reads as missing). */
    async getUserDeposit(userId: string, id: string) {
      const row = await client.deposit.findFirst({
        where: { id, userId },
        include: { upiAccount: { select: { upiId: true, payeeName: true } } },
      });
      return row ? { ...toDeposit(row), upiAccount: row.upiAccount } : null;
    },

    async listUserDeposits(userId: string, take = 10) {
      const rows = await client.deposit.findMany({
        where: { userId },
        orderBy: { createdAt: "desc" },
        take,
      });
      return rows.map(toDeposit);
    },

    /**
     * Admin queue. Under review = oldest submission first (fair order); other tabs newest first.
     * Cursor pages of 50: pass the last id of the previous page.
     */
    async listForReview(status: DepositStatus, cursor?: string) {
      const rows = await client.deposit.findMany({
        where: { status },
        orderBy:
          status === "UNDER_REVIEW"
            ? [{ submittedAt: "asc" }, { id: "asc" }]
            : [{ createdAt: "desc" }, { id: "desc" }],
        take: PAGE + 1,
        ...(cursor && { cursor: { id: cursor }, skip: 1 }),
        include: {
          user: { select: { name: true, email: true, phoneNumber: true } },
          upiAccount: { select: { upiId: true } },
          reviewedBy: { select: { name: true } },
        },
      });
      const page = rows.slice(0, PAGE);
      return {
        items: page.map((r) => ({
          ...toDeposit(r),
          user: r.user,
          upiId: r.upiAccount.upiId,
          reviewedByName: r.reviewedBy?.name ?? null,
        })),
        nextCursor: rows.length > PAGE ? page.at(-1)?.id : undefined,
      };
    },

    /**
     * Per UPI ID: paise ordered today (what counts toward its daily cap) and orders whose money
     * could still land there (unpaid and not expired, or paid and waiting for review).
     */
    async upiStats(now: Date) {
      const [used, open] = await Promise.all([
        client.deposit.groupBy({
          by: ["upiAccountId"],
          where: {
            status: { in: [...COUNTED] },
            createdAt: { gte: istDayStart(now) },
          },
          _sum: { inrPaise: true },
        }),
        client.deposit.groupBy({
          by: ["upiAccountId"],
          where: {
            OR: [
              { status: "AWAITING_PAYMENT", expiresAt: { gt: now } },
              { status: "UNDER_REVIEW" },
            ],
          },
          _count: { _all: true },
        }),
      ]);
      const stats = new Map<
        string,
        { usedTodayPaise: bigint; openOrders: number }
      >();
      const entry = (id: string) => {
        let e = stats.get(id);
        if (!e) stats.set(id, (e = { usedTodayPaise: 0n, openOrders: 0 }));
        return e;
      };
      for (const r of used)
        entry(r.upiAccountId).usedTodayPaise = r._sum.inrPaise ?? 0n;
      for (const r of open) entry(r.upiAccountId).openOrders = r._count._all;
      return stats;
    },

    /** Admin home: buys waiting for review, and money in (approved buys by review time). */
    async depositStats(now: Date) {
      const w = statWindows(now);
      const sumSince = (since: Date) =>
        client.deposit
          .aggregate({
            where: { status: "APPROVED", reviewedAt: { gte: since } },
            _sum: { inrPaise: true },
          })
          .then((r) => r._sum.inrPaise ?? 0n);
      const [underReview, today, week, month] = await Promise.all([
        client.deposit.count({ where: { status: "UNDER_REVIEW" } }),
        sumSince(w.today),
        sumSince(w.week),
        sumSince(w.month),
      ]);
      return { underReview, inPaise: { today, week, month } };
    },
  };
}
