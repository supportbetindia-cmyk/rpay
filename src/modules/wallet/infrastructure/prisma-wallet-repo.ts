import { ConflictError } from "@/core/errors";
import type { Tx } from "@/core/unit-of-work";
import { Prisma, type PrismaClient } from "@/generated/prisma/client";
import { prismaTx } from "@/lib/unit-of-work";
import type { Deltas } from "../domain/ledger";
import type {
  Balance,
  Mismatch,
  NewLedgerEntry,
  WalletRepo,
} from "../application/ports";

type BalanceRow = { availableRp: bigint; lockedRp: bigint };

/** WalletRepo on Postgres. Takes the client so integration tests can pass the test-branch one. */
export function makePrismaWalletRepo(client: PrismaClient): WalletRepo {
  return {
    async apply(tx: Tx, userId: string, d: Deltas): Promise<Balance | null> {
      const db = prismaTx(tx);
      // Each branch is ONE statement. Its row lock serialises concurrent changes to the
      // same wallet under READ COMMITTED, so no explicit locking is needed (spec section 7).
      const rows =
        d.available >= 0n && d.locked >= 0n
          ? // Only adds (credit): create the wallet on first use (decision 1).
            await db.$queryRaw<BalanceRow[]>`
              INSERT INTO wallet ("userId", "availableRp", "lockedRp")
              VALUES (${userId}, ${d.available}::bigint, ${d.locked}::bigint)
              ON CONFLICT ("userId") DO UPDATE SET
                "availableRp" = wallet."availableRp" + EXCLUDED."availableRp",
                "lockedRp"    = wallet."lockedRp"    + EXCLUDED."lockedRp",
                "updatedAt"   = now()
              RETURNING "availableRp", "lockedRp"`
          : // Takes something away: only if neither balance would go below 0.
            // No wallet row → 0 rows → insufficient, which is right.
            await db.$queryRaw<BalanceRow[]>`
              UPDATE wallet SET
                "availableRp" = "availableRp" + ${d.available}::bigint,
                "lockedRp"    = "lockedRp"    + ${d.locked}::bigint,
                "updatedAt"   = now()
              WHERE "userId" = ${userId}
                AND "availableRp" + ${d.available}::bigint >= 0
                AND "lockedRp"    + ${d.locked}::bigint    >= 0
              RETURNING "availableRp", "lockedRp"`;
      return rows[0] ?? null;
    },

    async appendLedger(tx: Tx, entry: NewLedgerEntry): Promise<void> {
      try {
        await prismaTx(tx).ledgerEntry.create({ data: entry });
      } catch (error) {
        // Unique (referenceType, referenceId, kind): this deposit/withdrawal step already happened.
        if (
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === "P2002"
        ) {
          throw new ConflictError("Already applied");
        }
        throw error;
      }
    },

    async getBalance(userId: string): Promise<Balance> {
      const wallet = await client.wallet.findUnique({
        where: { userId },
        select: { availableRp: true, lockedRp: true },
      });
      return wallet ?? { availableRp: 0n, lockedRp: 0n };
    },

    async findMismatches(): Promise<Mismatch[]> {
      // FULL JOIN: catches a wallet with no ledger and a ledger with no wallet.
      const rows = await client.$queryRaw<
        {
          userId: string;
          walletAvailable: bigint;
          walletLocked: bigint;
          ledgerAvailable: bigint;
          ledgerLocked: bigint;
        }[]
      >`
        SELECT COALESCE(w."userId", l."userId")       AS "userId",
               COALESCE(w."availableRp", 0)::bigint    AS "walletAvailable",
               COALESCE(w."lockedRp", 0)::bigint       AS "walletLocked",
               COALESCE(l.available, 0)::bigint        AS "ledgerAvailable",
               COALESCE(l.locked, 0)::bigint           AS "ledgerLocked"
        FROM wallet w
        FULL JOIN (
          SELECT "userId", SUM("availableDelta") AS available, SUM("lockedDelta") AS locked
          FROM ledger_entry GROUP BY "userId"
        ) l ON l."userId" = w."userId"
        WHERE COALESCE(w."availableRp", 0) <> COALESCE(l.available, 0)
           OR COALESCE(w."lockedRp", 0)    <> COALESCE(l.locked, 0)
        ORDER BY 1`;
      return rows.map((r) => ({
        userId: r.userId,
        wallet: { availableRp: r.walletAvailable, lockedRp: r.walletLocked },
        ledger: { availableRp: r.ledgerAvailable, lockedRp: r.ledgerLocked },
      }));
    },
  };
}
