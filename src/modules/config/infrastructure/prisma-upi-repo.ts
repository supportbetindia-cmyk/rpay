import { ConflictError } from "@/core/errors";
import { uniqueIndex } from "@/lib/prisma-errors";
import { prismaTx } from "@/lib/unit-of-work";
import type { UpiAccountRepo } from "../application/ports";

const FIELDS = {
  id: true,
  upiId: true,
  payeeName: true,
  dailyCapPaise: true,
  active: true,
} as const;

export function makePrismaUpiRepo(): UpiAccountRepo {
  return {
    async insert(tx, a) {
      try {
        return await prismaTx(tx).upiAccount.create({
          data: a,
          select: FIELDS,
        });
      } catch (error) {
        // IDs are stored lowercase (normalizeUpiId), so this index is case-insensitive in effect.
        if (uniqueIndex(error) === "upi_account_upiId_key")
          throw new ConflictError(
            "This UPI ID is already added. Switch it on instead.",
          );
        throw error;
      }
    },
    find: (tx, id) =>
      prismaTx(tx).upiAccount.findUnique({ where: { id }, select: FIELDS }),
    update: (tx, id, set) =>
      prismaTx(tx).upiAccount.update({
        where: { id },
        data: set,
        select: FIELDS,
      }),
  };
}
