import { ConflictError } from "@/core/errors";
import { rateFromDecimal, rateToDecimal } from "@/core/money";
import type { Prisma } from "@/generated/prisma/client";
import { uniqueIndex } from "@/lib/prisma-errors";
import { newReference } from "@/lib/reference";
import { prismaTx } from "@/lib/unit-of-work";
import type {
  PayoutSnapshot,
  Withdrawal,
  WithdrawalRepo,
} from "../application/ports";

// Statuses that count toward the daily limit.
const COUNTED = ["PENDING", "PROCESSING", "PAID"] as const;

export function makePrismaWithdrawalRepo(): WithdrawalRepo {
  return {
    async insert(tx, w) {
      try {
        const row = await prismaTx(tx).withdrawal.create({
          data: {
            ...w,
            rate: rateToDecimal(w.rate),
            payoutSnapshot: w.payoutSnapshot as Prisma.InputJsonObject,
            reference: newReference("WD"),
          },
        });
        return toWithdrawal(row);
      } catch (error) {
        const index = uniqueIndex(error);
        if (index === "withdrawal_one_open_per_user")
          throw new ConflictError(
            "You already have an open sell. Wait for it to finish or cancel it.",
          );
        // ponytail: ~40-bit reference, no retry (Postgres aborts the transaction), as for deposits.
        if (index === "withdrawal_reference_key")
          throw new ConflictError(
            "Couldn't create the sell. Please try again.",
          );
        throw error;
      }
    },

    async sumToday(tx, userId, since) {
      const { _sum } = await prismaTx(tx).withdrawal.aggregate({
        where: {
          userId,
          status: { in: [...COUNTED] },
          createdAt: { gte: since },
        },
        _sum: { inrPaise: true },
      });
      return _sum.inrPaise ?? 0n;
    },

    // One conditional UPDATE with every guard in its WHERE. Under READ COMMITTED a concurrent
    // writer waits on the row lock and re-checks the WHERE, so exactly one change wins.
    async transition(tx, t) {
      const db = prismaTx(tx);
      const guards: Prisma.WithdrawalWhereInput[] = [
        { id: t.id, status: { in: t.from } },
      ];
      if (t.userId !== undefined) guards.push({ userId: t.userId });
      if (t.notOwnedBy !== undefined)
        guards.push({ userId: { not: t.notOwnedBy } });
      if (t.claimedBy !== undefined)
        guards.push({
          OR: [{ claimedById: null }, { claimedById: t.claimedBy }],
        });
      if (t.approvedIfAtLeast !== undefined)
        guards.push({
          OR: [
            { inrPaise: { lt: t.approvedIfAtLeast } },
            { approvedById: { not: null } },
          ],
        });
      try {
        const { count } = await db.withdrawal.updateMany({
          where: { AND: guards },
          data: { ...t.set, status: t.to },
        });
        if (count === 0) return null;
      } catch (error) {
        if (uniqueIndex(error) === "withdrawal_payoutRef_key")
          throw new ConflictError(
            "This payout reference is already recorded on another sell",
          );
        throw error;
      }
      // Our UPDATE holds the row lock until commit, so this read sees exactly what we wrote.
      return toWithdrawal(
        await db.withdrawal.findUniqueOrThrow({ where: { id: t.id } }),
      );
    },

    async approve(tx, a) {
      const db = prismaTx(tx);
      const { count } = await db.withdrawal.updateMany({
        where: {
          id: a.id,
          status: "PROCESSING",
          inrPaise: { gte: a.minPaise },
          approvedById: null,
          claimedById: { not: a.actorId },
          userId: { not: a.actorId },
        },
        data: { approvedById: a.actorId, approvedAt: a.at },
      });
      if (count === 0) return null;
      return toWithdrawal(
        await db.withdrawal.findUniqueOrThrow({ where: { id: a.id } }),
      );
    },

    async find(tx, id) {
      const row = await prismaTx(tx).withdrawal.findUnique({ where: { id } });
      return row ? toWithdrawal(row) : null;
    },
  };
}

type Row = Prisma.WithdrawalGetPayload<object>;

export function toWithdrawal(row: Row): Withdrawal {
  const { rate, payoutSnapshot, ...rest } = row;
  return {
    ...rest,
    rate: rateFromDecimal(rate.toFixed(4)),
    // Written only by insert() above from a PayoutSnapshot; never edited (W2).
    payoutSnapshot: payoutSnapshot as unknown as PayoutSnapshot,
  };
}
