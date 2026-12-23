import { ValidationError } from "@/core/errors";
import { rate, rateFromDecimal, rateToDecimal } from "@/core/money";
import { type RateLimiter, throttle } from "@/core/rate-limiter";
import type { Tx, UnitOfWork } from "@/core/unit-of-work";
import {
  adminThrottleKey,
  type Admin,
  type PauseKey,
  type RateRecord,
  type RecordAudit,
  type SettingsRepo,
} from "./ports";

export type PauseSide = "buy" | "sell";
export const PAUSE_KEY: Record<PauseSide, PauseKey> = {
  buy: "buying_paused",
  sell: "selling_paused",
};

// ₹10,000 per RP: stays well inside Decimal(12,4) and catches "105" typed for "1.05".
const MAX_RATE = rate(100_000_000n);

type Deps = {
  uow: UnitOfWork;
  repo: SettingsRepo;
  audit: RecordAudit;
  limiter: RateLimiter;
};

/** Rates and pause switches (admin spec P5–P8, P11). Callers check ADMIN + recent sign-in first. */
export function makeSettingsAdmin({ uow, repo, audit, limiter }: Deps) {
  const log = (
    tx: Tx,
    who: Admin,
    action: string,
    entityType: string,
    entityId: string,
    before: Record<string, unknown> | undefined,
    after: Record<string, unknown>,
  ) =>
    audit(tx, {
      actorId: who.actorId,
      action,
      entityType,
      entityId,
      before,
      after,
      ip: who.ip,
      userAgent: who.userAgent,
    });

  return {
    async setRate(
      input: Admin & { buy: string; sell: string },
    ): Promise<RateRecord> {
      const buy = rateFromDecimal(input.buy); // > 0, at most 4 decimals
      const sell = rateFromDecimal(input.sell);
      if (buy > MAX_RATE || sell > MAX_RATE)
        throw new ValidationError("Rate must be at most ₹10,000 per RP");
      if (sell > buy)
        throw new ValidationError(
          "Sell rate can't be higher than the buy rate",
        ); // P6
      await throttle(limiter, adminThrottleKey(input.actorId), 30, 60);

      return uow.run(async (tx) => {
        const current = await repo.currentRate(tx);
        if (current?.buy === buy && current.sell === sell) return current; // no-op (P8)
        const next = await repo.insertRate(tx, {
          buy,
          sell,
          createdById: input.actorId,
        }); // P5: a new row; old rows stay as history
        await log(
          tx,
          input,
          "rate.set",
          "rate",
          next.id,
          current
            ? {
                buy: rateToDecimal(current.buy),
                sell: rateToDecimal(current.sell),
              }
            : undefined,
          { buy: rateToDecimal(buy), sell: rateToDecimal(sell) },
        );
        return next;
      });
    },

    async setPause(
      input: Admin & { side: PauseSide; paused: boolean },
    ): Promise<void> {
      await throttle(limiter, adminThrottleKey(input.actorId), 30, 60);
      const key = PAUSE_KEY[input.side];
      await uow.run(async (tx) => {
        if ((await repo.isPaused(tx, key)) === input.paused) return; // no-op (P8)
        await repo.setPaused(tx, key, input.paused);
        await log(
          tx,
          input,
          `setting.${key}`,
          "app_setting",
          key,
          { paused: !input.paused },
          { paused: input.paused },
        );
      });
    },
  };
}
