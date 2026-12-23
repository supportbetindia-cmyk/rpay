import { rateFromDecimal, rateToDecimal } from "@/core/money";
import { prismaTx } from "@/lib/unit-of-work";
import type { SettingsRepo } from "../application/ports";

const toRecord = (row: {
  id: string;
  buyRate: { toFixed(n: number): string };
  sellRate: { toFixed(n: number): string };
}) => ({
  id: row.id,
  buy: rateFromDecimal(row.buyRate.toFixed(4)),
  sell: rateFromDecimal(row.sellRate.toFixed(4)),
});

export function makePrismaSettingsRepo(): SettingsRepo {
  return {
    async currentRate(tx) {
      const row = await prismaTx(tx).rate.findFirst({
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      });
      return row ? toRecord(row) : null;
    },
    async insertRate(tx, r) {
      return toRecord(
        await prismaTx(tx).rate.create({
          data: {
            buyRate: rateToDecimal(r.buy),
            sellRate: rateToDecimal(r.sell),
            createdById: r.createdById,
          },
        }),
      );
    },
    async isPaused(tx, key) {
      const row = await prismaTx(tx).appSetting.findUnique({ where: { key } });
      return row?.value ?? false;
    },
    async setPaused(tx, key, paused) {
      await prismaTx(tx).appSetting.upsert({
        where: { key },
        create: { key, value: paused },
        update: { value: paused },
      });
    },
  };
}
