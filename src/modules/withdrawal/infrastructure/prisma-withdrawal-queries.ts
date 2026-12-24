import { statWindows } from "@/core/time";
import type { PrismaClient } from "@/generated/prisma/client";
import type { WithdrawalStatus } from "../application/ports";
import { toWithdrawal } from "./prisma-withdrawal-repo";

const PAGE = 50;

/** Plain reads for pages. No business logic, so no use case or port. */
export function makeWithdrawalQueries(client: PrismaClient) {
  return {
    /** The user's own sell, or null (someone else's reads as missing). */
    async getUserWithdrawal(userId: string, id: string) {
      const row = await client.withdrawal.findFirst({ where: { id, userId } });
      return row ? toWithdrawal(row) : null;
    },

    async listUserWithdrawals(userId: string, take = 10) {
      const rows = await client.withdrawal.findMany({
        where: { userId },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take,
      });
      return rows.map(toWithdrawal);
    },

    /**
     * Admin queue. Open tabs are oldest first (fair order, and the 24 h target, Q14);
     * closed tabs newest first. Cursor pages of 50: pass the last id of the previous page.
     */
    async listWithdrawalsForReview(status: WithdrawalStatus, cursor?: string) {
      const open = status === "PENDING" || status === "PROCESSING";
      const rows = await client.withdrawal.findMany({
        where: { status },
        orderBy: open
          ? [{ createdAt: "asc" }, { id: "asc" }]
          : [{ createdAt: "desc" }, { id: "desc" }],
        take: PAGE + 1,
        ...(cursor && { cursor: { id: cursor }, skip: 1 }),
        include: {
          user: { select: { name: true, email: true, phoneNumber: true } },
          claimedBy: { select: { name: true } },
          approvedBy: { select: { name: true } },
        },
      });
      const page = rows.slice(0, PAGE);
      return {
        items: page.map((r) => ({
          ...toWithdrawal(r),
          user: r.user,
          claimedByName: r.claimedBy?.name ?? null,
          approvedByName: r.approvedBy?.name ?? null,
        })),
        nextCursor: rows.length > PAGE ? page.at(-1)?.id : undefined,
      };
    },

    /** Admin home: open sells (and how many are past 24 h), and money out (paid sells by paidAt). */
    async withdrawalStats(now: Date) {
      const w = statWindows(now);
      const sumSince = (since: Date) =>
        client.withdrawal
          .aggregate({
            where: { status: "PAID", paidAt: { gte: since } },
            _sum: { inrPaise: true },
          })
          .then((r) => r._sum.inrPaise ?? 0n);
      // Same rule as the queue's "Over 24 h" badge.
      const dayAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000);
      const [pending, processing, overdue, today, week, month] =
        await Promise.all([
          client.withdrawal.count({ where: { status: "PENDING" } }),
          client.withdrawal.count({ where: { status: "PROCESSING" } }),
          client.withdrawal.count({
            where: {
              status: { in: ["PENDING", "PROCESSING"] },
              createdAt: { lt: dayAgo },
            },
          }),
          sumSince(w.today),
          sumSince(w.week),
          sumSince(w.month),
        ]);
      return {
        pending,
        processing,
        overdue,
        outPaise: { today, week, month },
      };
    },
  };
}
