import { randomBytes } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { ConflictError, ValidationError } from "@/core/errors";
import type { RateLimiter } from "@/core/rate-limiter";
import { makeFieldCrypto } from "@/lib/field-crypto";
import { makePrismaUnitOfWork } from "@/lib/unit-of-work";
import { createTestUser, resetTables, testDb } from "@/test/test-db";
import { makePayoutMethods } from "../application/payout-methods";
import {
  makePayoutQueries,
  makePrismaPayoutMethodRepo,
} from "./prisma-payout-method-repo";

// Payout methods on real Postgres with real encryption. Only the rate limiter is faked.
const crypto = makeFieldCrypto(randomBytes(32).toString("base64"));
let clock = new Date();
const uow = makePrismaUnitOfWork(testDb);
const payout = makePayoutMethods({
  uow,
  repo: makePrismaPayoutMethodRepo(),
  cipher: crypto,
  limiter: {
    hit: async () => ({ allowed: true, retryAfterSec: 0 }),
  } satisfies RateLimiter,
  now: () => clock,
});
const { listUserPayoutMethods } = makePayoutQueries(testDb);

let user: string;
const bank = () => ({
  userId: user,
  holderName: "Int Test",
  type: "BANK" as const,
  accountNumber: "1234 5678 9012",
  ifsc: "HDFC0001234",
});

beforeEach(async () => {
  await resetTables();
  clock = new Date();
  user = await createTestUser();
});
afterAll(async () => {
  await resetTables();
  await testDb.$disconnect();
});

describe("payout methods on Postgres", () => {
  it("stores the account number only encrypted, and it decrypts back", async () => {
    const m = await payout.add(bank());
    const row = await testDb.payoutMethod.findUniqueOrThrow({
      where: { id: m.id },
    });
    expect(JSON.stringify(row)).not.toContain("123456789012");
    expect(row.accountLast4).toBe("9012");
    expect(crypto.decrypt(row.accountNumberEnc!)).toBe("123456789012");
  });

  it("refuses the same active account twice, allows it again after removal", async () => {
    const m = await payout.add(bank());
    await expect(payout.add(bank())).rejects.toThrow(
      new ConflictError("This account is already saved"),
    );
    await payout.remove({ userId: user, id: m.id });
    await expect(payout.add(bank())).resolves.toBeTruthy();
    expect(await testDb.payoutMethod.count()).toBe(2);
  });

  it("is usable only after 24 hours", async () => {
    const m = await payout.add(bank());
    const at = (ms: number) => new Date(clock.getTime() + ms);
    await expect(
      uow.run((tx) => payout.getUsable(tx, user, m.id, at(86_399_000))),
    ).rejects.toThrow(ValidationError);
    await expect(
      uow.run((tx) => payout.getUsable(tx, user, m.id, at(86_400_000))),
    ).resolves.toMatchObject({ type: "BANK", accountLast4: "9012" });
  });

  it("lists only active methods and never the ciphertext", async () => {
    const a = await payout.add(bank());
    await payout.add({
      userId: user,
      holderName: "Int Test",
      type: "UPI",
      upiId: "int@ybl",
    });
    await payout.remove({ userId: user, id: a.id });

    const list = await listUserPayoutMethods(user);
    expect(list.map((m) => m.upiId)).toEqual(["int@ybl"]);
    expect(Object.keys(list[0]!)).not.toContain("accountNumberEnc");
  });
});
