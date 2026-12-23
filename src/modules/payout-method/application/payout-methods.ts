import { NotFoundError, ValidationError } from "@/core/errors";
import { type RateLimiter, throttle } from "@/core/rate-limiter";
import type { Tx, UnitOfWork } from "@/core/unit-of-work";
import { isUpiId, normalizeUpiId } from "@/core/upi";
import {
  COOLING_MS,
  normalizeAccountNumber,
  normalizeIfsc,
} from "../domain/payout";
import type {
  Cipher,
  Clock,
  PayoutMethod,
  PayoutMethodRepo,
  PayoutSnapshot,
} from "./ports";

type Deps = {
  uow: UnitOfWork;
  repo: PayoutMethodRepo;
  cipher: Cipher;
  limiter: RateLimiter;
  now: Clock;
};

/** holderName comes from the signed-in user's account on the server, never from the form (Q10). */
type AddInput = { userId: string; holderName: string } & (
  | { type: "BANK"; accountNumber: string; ifsc: string }
  | { type: "UPI"; upiId: string }
);

const IST = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata",
  day: "numeric",
  month: "short",
  hour: "numeric",
  minute: "2-digit",
});

export function makePayoutMethods({ uow, repo, cipher, limiter, now }: Deps) {
  function details(input: AddInput) {
    if (input.type === "BANK") {
      const account = normalizeAccountNumber(input.accountNumber);
      const ifsc = normalizeIfsc(input.ifsc);
      return {
        accountNumberEnc: cipher.encrypt(account),
        accountLast4: account.slice(-4),
        ifsc,
        upiId: null,
        // Same number at another bank is another account, so the IFSC is part of the key.
        accountHash: cipher.hash(`BANK:${ifsc}:${account}`),
      };
    }
    const upiId = normalizeUpiId(input.upiId);
    if (!isUpiId(upiId))
      throw new ValidationError("Enter a UPI ID like name@bank");
    return {
      accountNumberEnc: null,
      accountLast4: null,
      ifsc: null,
      upiId,
      accountHash: cipher.hash(`UPI:${upiId}`),
    };
  }

  return {
    async add(input: AddInput): Promise<PayoutMethod> {
      const holderName = input.holderName.trim();
      if (!holderName)
        throw new ValidationError("Add your name to your profile first");
      const fields = details(input);
      await throttle(limiter, `payout:add:${input.userId}`, 5, 24 * 60 * 60); // W15
      const at = now();
      return uow.run((tx) =>
        repo.insert(tx, {
          userId: input.userId,
          type: input.type,
          holderName,
          ...fields,
          usableAfter: new Date(at.getTime() + COOLING_MS),
        }),
      );
    },

    /** Soft delete. Open sells keep their snapshot, so they're unaffected (W2). */
    async remove({ userId, id }: { userId: string; id: string }) {
      const removed = await uow.run((tx) =>
        repo.disable(tx, id, userId, now()),
      );
      if (!removed) throw new NotFoundError("Payout method not found");
    },

    /** For withdrawal, inside its transaction: the method's details if the user may pay out to it now. */
    async getUsable(
      tx: Tx,
      userId: string,
      id: string,
      at: Date,
    ): Promise<PayoutSnapshot> {
      const m = await repo.find(tx, id);
      if (!m || m.userId !== userId || m.disabledAt)
        throw new NotFoundError("Payout method not found");
      if (m.usableAfter > at)
        throw new ValidationError(
          `New accounts can be used after 24 hours. You can use this one from ${IST.format(m.usableAfter)}.`,
        );
      return {
        type: m.type,
        holderName: m.holderName,
        accountNumberEnc: m.accountNumberEnc,
        accountLast4: m.accountLast4,
        ifsc: m.ifsc,
        upiId: m.upiId,
      };
    },
  };
}
