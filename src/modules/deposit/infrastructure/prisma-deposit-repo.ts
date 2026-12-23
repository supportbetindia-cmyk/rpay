import { ConflictError } from "@/core/errors";
import { rateFromDecimal, rateToDecimal } from "@/core/money";
import type { Prisma } from "@/generated/prisma/client";
import { uniqueIndex } from "@/lib/prisma-errors";
import { newReference } from "@/lib/reference";
import { prismaTx } from "@/lib/unit-of-work";
import type { Deposit, DepositRepo } from "../application/ports";

// Statuses that count toward the daily and UPI caps (also used by the admin UPI stats).
export const COUNTED = [
  "AWAITING_PAYMENT",
  "UNDER_REVIEW",
  "APPROVED",
] as const;

export function makePrismaDepositRepo(): DepositRepo {
  return {
    async insert(tx, d) {
      try {
        const row = await prismaTx(tx).deposit.create({
          data: {
            ...d,
            rate: rateToDecimal(d.rate),
            reference: newReference("RP"),
          },
        });
        return toDeposit(row);
      } catch (error) {
        const index = uniqueIndex(error);
        if (index === "deposit_one_open_per_user")
          throw new ConflictError(
            "You already have an open order. Pay or cancel it first.",
          );
        // ponytail: ~40-bit reference, so a clash is ~1 in 10^12 per order. No retry: Postgres
        // aborts the transaction on the error, so a retry would need a savepoint.
        if (index === "deposit_reference_key")
          throw new ConflictError(
            "Couldn't create the order. Please try again.",
          );
        throw error;
      }
    },

    async expireStaleOpen(tx, userId, now) {
      await prismaTx(tx).deposit.updateMany({
        where: { userId, status: "AWAITING_PAYMENT", expiresAt: { lte: now } },
        data: { status: "EXPIRED" },
      });
    },

    async sumToday(tx, userId, since) {
      const { _sum } = await prismaTx(tx).deposit.aggregate({
        where: {
          userId,
          status: { in: [...COUNTED] },
          createdAt: { gte: since },
        },
        _sum: { inrPaise: true },
      });
      return _sum.inrPaise ?? 0n;
    },

    async upiUsageSince(tx, since) {
      const rows = await prismaTx(tx).deposit.groupBy({
        by: ["upiAccountId"],
        where: { status: { in: [...COUNTED] }, createdAt: { gte: since } },
        _sum: { inrPaise: true },
      });
      return new Map(rows.map((r) => [r.upiAccountId, r._sum.inrPaise ?? 0n]));
    },

    // One conditional UPDATE (… WHERE id AND status = :from …). Under READ COMMITTED a concurrent
    // writer waits on the row lock and re-checks the WHERE, so exactly one transition wins.
    async transition(tx, t) {
      const db = prismaTx(tx);
      try {
        const { count } = await db.deposit.updateMany({
          where: {
            id: t.id,
            status: t.from,
            ...(t.userId !== undefined && { userId: t.userId }),
            ...(t.notOwnedBy !== undefined && {
              userId: { not: t.notOwnedBy },
            }),
            ...(t.notExpiredAt && { expiresAt: { gt: t.notExpiredAt } }),
          },
          data: { ...t.set, status: t.to },
        });
        if (count === 0) return null;
      } catch (error) {
        if (uniqueIndex(error) === "deposit_utr_key")
          throw new ConflictError("This UTR has already been used");
        throw error;
      }
      // Our UPDATE holds the row lock until commit, so this read sees exactly what we wrote.
      return toDeposit(
        await db.deposit.findUniqueOrThrow({ where: { id: t.id } }),
      );
    },

    async find(tx, id) {
      const row = await prismaTx(tx).deposit.findUnique({ where: { id } });
      return row ? toDeposit(row) : null;
    },
  };
}

type Row = Prisma.DepositGetPayload<object>;

export function toDeposit(row: Row): Deposit {
  const { rate, ...rest } = row;
  return { ...rest, rate: rateFromDecimal(rate.toFixed(4)) };
}
