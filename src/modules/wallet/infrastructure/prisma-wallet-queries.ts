import type { PrismaClient } from "@/generated/prisma/client";

export type LedgerRow = {
  id: string;
  kind: string; // LedgerKind
  availableDelta: bigint;
  lockedDelta: bigint;
  availableAfter: bigint;
  lockedAfter: bigint;
  referenceType: string;
  referenceId: string;
  createdAt: Date;
};

const PAGE = 50;

/** Read-only views of the ledger for admin screens. Writes only ever go through wallet-service. */
export function makeWalletQueries(client: PrismaClient) {
  return {
    /** Newest first. `before` = the last row id of the previous page. */
    async listLedger(
      userId: string,
      { before, take = PAGE }: { before?: string; take?: number } = {},
    ): Promise<{ items: LedgerRow[]; nextCursor: string | null }> {
      const rows = await client.ledgerEntry.findMany({
        where: { userId },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: take + 1,
        ...(before && { cursor: { id: before }, skip: 1 }),
        select: {
          id: true,
          kind: true,
          availableDelta: true,
          lockedDelta: true,
          availableAfter: true,
          lockedAfter: true,
          referenceType: true,
          referenceId: true,
          createdAt: true,
        },
      });
      const items = rows.slice(0, take);
      return {
        items,
        nextCursor: rows.length > take ? (items.at(-1)?.id ?? null) : null,
      };
    },

    /** Admin home: all RP in wallets, available and held for sells. Exact bigint sums. */
    async walletTotals(): Promise<{ availableRp: bigint; lockedRp: bigint }> {
      const r = await client.wallet.aggregate({
        _sum: { availableRp: true, lockedRp: true },
      });
      return {
        availableRp: r._sum.availableRp ?? 0n,
        lockedRp: r._sum.lockedRp ?? 0n,
      };
    },
  };
}
