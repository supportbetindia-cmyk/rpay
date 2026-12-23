import { ConflictError } from "@/core/errors";
import type { PrismaClient } from "@/generated/prisma/client";
import { uniqueIndex } from "@/lib/prisma-errors";
import { prismaTx } from "@/lib/unit-of-work";
import type { PayoutMethodRepo } from "../application/ports";

const FIELDS = {
  id: true,
  userId: true,
  type: true,
  holderName: true,
  accountNumberEnc: true,
  accountLast4: true,
  ifsc: true,
  upiId: true,
  usableAfter: true,
  disabledAt: true,
  createdAt: true,
} as const;

export function makePrismaPayoutMethodRepo(): PayoutMethodRepo {
  return {
    async insert(tx, m) {
      try {
        return await prismaTx(tx).payoutMethod.create({
          data: m,
          select: FIELDS,
        });
      } catch (error) {
        if (uniqueIndex(error) === "payout_method_active_unique")
          throw new ConflictError("This account is already saved");
        throw error;
      }
    },
    find: (tx, id) =>
      prismaTx(tx).payoutMethod.findUnique({ where: { id }, select: FIELDS }),
    async disable(tx, id, userId, at) {
      const { count } = await prismaTx(tx).payoutMethod.updateMany({
        where: { id, userId, disabledAt: null },
        data: { disabledAt: at },
      });
      return count > 0;
    },
  };
}

/** The user's active payout methods for pages, newest first. Never returns the ciphertext. */
export function makePayoutQueries(client: PrismaClient) {
  return {
    listUserPayoutMethods: (userId: string) =>
      client.payoutMethod.findMany({
        where: { userId, disabledAt: null },
        select: {
          id: true,
          type: true,
          holderName: true,
          accountLast4: true,
          ifsc: true,
          upiId: true,
          usableAfter: true,
        },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      }),
  };
}
