import { UnavailableError } from "@/core/errors";
import { rateFromDecimal, type Rate } from "@/core/money";
import type { Tx } from "@/core/unit-of-work";
import type { PrismaClient } from "@/generated/prisma/client";
import { prismaTx } from "@/lib/unit-of-work";
import { PAUSE_KEY, type PauseSide } from "../application/settings-admin";

export type CurrentRate = { id: string; buy: Rate; sell: Rate };
export type UpiAccount = {
  id: string;
  upiId: string;
  payeeName: string;
  dailyCapPaise: bigint;
};

/**
 * Reads of rates, pause switches and UPI IDs. Changes go through application/upi-admin.ts
 * and application/settings-admin.ts.
 * Pass a Tx to read inside a money transaction; omit it for plain page reads.
 */
export function makePrismaConfig(client: PrismaClient) {
  const q = (tx?: Tx) => (tx ? prismaTx(tx) : client);

  return {
    /** The latest rate row is the current one (rows are versioned, never edited). */
    async getCurrentRate(tx?: Tx): Promise<CurrentRate> {
      const row = await q(tx).rate.findFirst({
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      });
      if (!row) throw new UnavailableError("Buying is unavailable right now");
      return {
        id: row.id,
        buy: rateFromDecimal(row.buyRate.toFixed(4)),
        sell: rateFromDecimal(row.sellRate.toFixed(4)),
      };
    },

    /** P7: a missing row means not paused. */
    async isPaused(side: PauseSide, tx?: Tx): Promise<boolean> {
      const row = await q(tx).appSetting.findUnique({
        where: { key: PAUSE_KEY[side] },
      });
      return row?.value ?? false;
    },

    /** Settings page: the last `take` rate rows, newest first, with who set them (null = seeded). */
    async listRateHistory(take = 20) {
      const rows = await client.rate.findMany({
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take,
        include: { createdBy: { select: { name: true } } },
      });
      return rows.map((r) => ({
        id: r.id,
        buy: rateFromDecimal(r.buyRate.toFixed(4)),
        sell: rateFromDecimal(r.sellRate.toFixed(4)),
        createdAt: r.createdAt,
        createdByName: r.createdBy?.name ?? null,
      }));
    },

    async listActiveUpiAccounts(tx?: Tx): Promise<UpiAccount[]> {
      return q(tx).upiAccount.findMany({
        where: { active: true },
        select: { id: true, upiId: true, payeeName: true, dailyCapPaise: true },
        orderBy: { createdAt: "asc" },
      });
    },

    /** Admin list: every UPI ID, on or off (not removed), oldest first. Usage comes from deposit's upiStats. */
    listUpiAccounts() {
      return client.upiAccount.findMany({
        where: { removedAt: null },
        select: {
          id: true,
          upiId: true,
          payeeName: true,
          dailyCapPaise: true,
          active: true,
          createdAt: true,
        },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      });
    },

    /** Admin "Removed" list, newest removal first, so a removed ID can be restored (C8). */
    listRemovedUpiAccounts() {
      return client.upiAccount.findMany({
        where: { removedAt: { not: null } },
        select: { id: true, upiId: true, payeeName: true },
        orderBy: [{ removedAt: "desc" }, { id: "asc" }],
      });
    },
  };
}
