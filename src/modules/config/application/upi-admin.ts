import { NotFoundError, ValidationError } from "@/core/errors";
import { formatInr } from "@/core/money";
import { type RateLimiter, throttle } from "@/core/rate-limiter";
import type { Tx, UnitOfWork } from "@/core/unit-of-work";
import { isUpiId, normalizeUpiId } from "@/core/upi";
import {
  adminThrottleKey,
  type Admin,
  type RecordAudit,
  type UpiAccountRecord,
  type UpiAccountRepo,
} from "./ports";

const REMOVED = "This UPI ID was removed";
const MIN_CAP = 10_000n; //          ₹100 (the smallest buy order)   (C4)
const MAX_CAP = 1_000_000_000n; // ₹1,00,00,000 (sanity bound)

function checkCap(cap: bigint): void {
  if (cap < MIN_CAP || cap > MAX_CAP)
    throw new ValidationError(
      `Daily limit must be between ${formatInr(MIN_CAP)} and ${formatInr(MAX_CAP)}`,
    );
}

function checkPayeeName(raw: string): string {
  const name = raw.trim();
  if (name.length < 2 || name.length > 50)
    throw new ValidationError("Payee name must be 2–50 characters");
  return name;
}

type Deps = {
  uow: UnitOfWork;
  repo: UpiAccountRepo;
  audit: RecordAudit;
  limiter: RateLimiter;
};

/** Admin changes to receiving UPI IDs (C1–C7). Callers check the ADMIN role first. */
export function makeUpiAdmin({ uow, repo, audit, limiter }: Deps) {
  const guard = (actorId: string) =>
    throttle(limiter, adminThrottleKey(actorId), 30, 60); // C7, shared with settings (P11)

  const log = (
    tx: Tx,
    who: Admin,
    action: string,
    id: string,
    before: Record<string, unknown> | undefined,
    after: Record<string, unknown>,
  ) =>
    audit(tx, {
      actorId: who.actorId,
      action,
      entityType: "upi_account",
      entityId: id,
      before,
      after,
      ip: who.ip,
      userAgent: who.userAgent,
    });

  return {
    async add(
      input: Admin & {
        upiId: string;
        payeeName: string;
        dailyCapPaise: bigint;
      },
    ): Promise<UpiAccountRecord> {
      const upiId = normalizeUpiId(input.upiId);
      if (!isUpiId(upiId))
        throw new ValidationError("Enter a UPI ID like name@bank");
      const payeeName = checkPayeeName(input.payeeName);
      checkCap(input.dailyCapPaise);
      await guard(input.actorId);

      return uow.run(async (tx) => {
        const a = await repo.insert(tx, {
          upiId,
          payeeName,
          dailyCapPaise: input.dailyCapPaise,
        });
        await log(tx, input, "upi.add", a.id, undefined, {
          upiId,
          payeeName,
          dailyCapPaise: a.dailyCapPaise,
          active: true,
        });
        return a;
      });
    },

    async setActive(
      input: Admin & { id: string; active: boolean },
    ): Promise<UpiAccountRecord> {
      await guard(input.actorId);
      return uow.run(async (tx) => {
        const a = await found(repo, tx, input.id);
        if (a.active === input.active) return a;
        if (a.removedAt) throw new ValidationError(REMOVED); // already so: nothing to change or log
        const updated = await repo.update(tx, a.id, { active: input.active });
        await log(
          tx,
          input,
          input.active ? "upi.enable" : "upi.disable",
          a.id,
          { active: a.active },
          { active: input.active },
        );
        return updated;
      });
    },

    async setCap(
      input: Admin & { id: string; dailyCapPaise: bigint },
    ): Promise<UpiAccountRecord> {
      checkCap(input.dailyCapPaise);
      await guard(input.actorId);
      return uow.run(async (tx) => {
        const a = await found(repo, tx, input.id);
        if (a.removedAt) throw new ValidationError(REMOVED);
        if (a.dailyCapPaise === input.dailyCapPaise) return a;
        const updated = await repo.update(tx, a.id, {
          dailyCapPaise: input.dailyCapPaise,
        });
        await log(
          tx,
          input,
          "upi.cap",
          a.id,
          { dailyCapPaise: a.dailyCapPaise },
          { dailyCapPaise: input.dailyCapPaise },
        );
        return updated;
      });
    },

    /** The payee name shown in payment links and on the buy screen; UPI apps show the bank's name. */
    async rename(
      input: Admin & { id: string; payeeName: string },
    ): Promise<UpiAccountRecord> {
      const payeeName = checkPayeeName(input.payeeName);
      await guard(input.actorId);
      return uow.run(async (tx) => {
        const a = await found(repo, tx, input.id);
        if (a.removedAt) throw new ValidationError(REMOVED);
        if (a.payeeName === payeeName) return a;
        const updated = await repo.update(tx, a.id, { payeeName });
        await log(
          tx,
          input,
          "upi.rename",
          a.id,
          { payeeName: a.payeeName },
          { payeeName },
        );
        return updated;
      });
    },

    /**
     * C8: hides an ID for good. Only an ID that's already off, so stopping buys stays a
     * separate, deliberate step. Open orders on it carry on, as with switching off.
     */
    async remove(input: Admin & { id: string }): Promise<UpiAccountRecord> {
      await guard(input.actorId);
      return uow.run(async (tx) => {
        const a = await found(repo, tx, input.id);
        if (a.removedAt) return a; // already removed: nothing to change or log
        if (a.active)
          throw new ValidationError("Switch it off before removing it");
        const updated = await repo.update(tx, a.id, { removedAt: new Date() });
        await log(
          tx,
          input,
          "upi.remove",
          a.id,
          { removed: false },
          { removed: true },
        );
        return updated;
      });
    },

    /**
     * C8 (changed 2026-12-26): undoes a remove. The ID comes back switched off, so taking
     * buys again stays a separate, deliberate Switch on.
     */
    async restore(input: Admin & { id: string }): Promise<UpiAccountRecord> {
      await guard(input.actorId);
      return uow.run(async (tx) => {
        const a = await found(repo, tx, input.id);
        if (!a.removedAt) return a; // not removed: nothing to change or log
        const updated = await repo.update(tx, a.id, { removedAt: null });
        await log(
          tx,
          input,
          "upi.restore",
          a.id,
          { removed: true },
          { removed: false },
        );
        return updated;
      });
    },
  };
}

async function found(
  repo: UpiAccountRepo,
  tx: Tx,
  id: string,
): Promise<UpiAccountRecord> {
  const a = await repo.find(tx, id);
  if (!a) throw new NotFoundError("UPI ID not found");
  return a;
}
