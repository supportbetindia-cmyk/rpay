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
  removedAt: true,
} as const;

// C8: a removed ID stays removed; adding it again is refused.
export const duplicateMessage = (removedAt: Date | null | undefined) =>
  removedAt
    ? "This UPI ID was removed earlier. Restore it from the Removed list."
    : "This UPI ID is already added. Switch it on instead.";

export function makePrismaUpiRepo(): UpiAccountRepo {
  return {
    async insert(tx, a) {
      // Look first: after a unique violation Postgres aborts the transaction, so nothing can be read then.
      const existing = await prismaTx(tx).upiAccount.findUnique({
        where: { upiId: a.upiId },
        select: { removedAt: true },
      });
      if (existing)
        throw new ConflictError(duplicateMessage(existing.removedAt));
      try {
        return await prismaTx(tx).upiAccount.create({
          data: a,
          select: FIELDS,
        });
      } catch (error) {
        // Two admins adding the same ID at once. IDs are stored lowercase (normalizeUpiId),
        // so this index is case-insensitive in effect.
        if (uniqueIndex(error) === "upi_account_upiId_key")
          throw new ConflictError(duplicateMessage(null));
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
