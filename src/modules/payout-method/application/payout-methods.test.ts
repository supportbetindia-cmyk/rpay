import { beforeEach, describe, expect, it } from "vitest";
import {
  ConflictError,
  NotFoundError,
  RateLimitedError,
  ValidationError,
} from "@/core/errors";
import type { Tx } from "@/core/unit-of-work";
import { FakePayout } from "./fake-payout";
import { makePayoutMethods } from "./payout-methods";

const TX = {} as Tx;
const bank = {
  userId: "u1",
  holderName: " Asha Kumar ",
  type: "BANK" as const,
  accountNumber: "1234 5678 9012",
  ifsc: "hdfc0001234",
};
const upi = {
  userId: "u1",
  holderName: "Asha Kumar",
  type: "UPI" as const,
  upiId: "Asha@OkAxis",
};

let world: FakePayout;
let payout: ReturnType<typeof makePayoutMethods>;
beforeEach(() => {
  world = new FakePayout();
  payout = makePayoutMethods(world);
});

describe("add", () => {
  it("stores a bank account encrypted with its last 4 digits, usable after 24 h", async () => {
    const m = await payout.add(bank);
    expect(m).toMatchObject({
      type: "BANK",
      holderName: "Asha Kumar",
      accountNumberEnc: "enc(123456789012)",
      accountLast4: "9012",
      ifsc: "HDFC0001234",
      upiId: null,
      usableAfter: new Date("2026-12-24T06:30:00.000Z"),
    });
    expect(world.hashes.get(m.id)).toBe("hash(BANK:HDFC0001234:123456789012)");
  });

  it("stores a UPI ID lowercase, with no bank fields", async () => {
    expect(await payout.add(upi)).toMatchObject({
      type: "UPI",
      upiId: "asha@okaxis",
      accountNumberEnc: null,
      accountLast4: null,
      ifsc: null,
    });
  });

  it.each([
    ["a short account number", { ...bank, accountNumber: "12345678" }],
    ["a bad IFSC", { ...bank, ifsc: "HDFC1001234" }],
    ["a bad UPI ID", { ...upi, upiId: "asha@" }],
    ["a user with no name", { ...upi, holderName: "  " }],
  ])("refuses %s and saves nothing", async (_, input) => {
    await expect(payout.add(input)).rejects.toThrow(ValidationError);
    expect(world.rows.size).toBe(0);
  });

  it("refuses the same active account twice, even typed differently", async () => {
    await payout.add(bank);
    await expect(
      payout.add({
        ...bank,
        accountNumber: "123456789012",
        ifsc: "HDFC0001234",
      }),
    ).rejects.toThrow(ConflictError);
    await payout.add(upi);
    await expect(payout.add({ ...upi, upiId: "asha@okaxis" })).rejects.toThrow(
      ConflictError,
    );
  });

  it("is rate limited before anything is saved", async () => {
    world.blocked = true;
    await expect(payout.add(bank)).rejects.toThrow(RateLimitedError);
    expect(world.rows.size).toBe(0);
  });
});

describe("remove", () => {
  it("soft-deletes the user's own method; then it can be added again", async () => {
    const m = await payout.add(bank);
    await payout.remove({ userId: "u1", id: m.id });
    expect(world.rows.get(m.id)?.disabledAt).toEqual(world.clock);
    await expect(payout.add(bank)).resolves.toBeTruthy();
  });

  it("refuses someone else's method or one already removed", async () => {
    const m = await payout.add(bank);
    await expect(payout.remove({ userId: "u2", id: m.id })).rejects.toThrow(
      NotFoundError,
    );
    await payout.remove({ userId: "u1", id: m.id });
    await expect(payout.remove({ userId: "u1", id: m.id })).rejects.toThrow(
      NotFoundError,
    );
  });
});

describe("getUsable", () => {
  it("refuses a method still in its 24 h cooling period, saying when it opens", async () => {
    const m = await payout.add(bank);
    await expect(
      payout.getUsable(TX, "u1", m.id, new Date("2026-12-24T06:29:59.000Z")),
    ).rejects.toThrow(/after 24 hours.*24 Dec/);
  });

  it("returns the snapshot once usable", async () => {
    const m = await payout.add(bank);
    expect(
      await payout.getUsable(
        TX,
        "u1",
        m.id,
        new Date("2026-12-24T06:30:00.000Z"),
      ),
    ).toEqual({
      type: "BANK",
      holderName: "Asha Kumar",
      accountNumberEnc: "enc(123456789012)",
      accountLast4: "9012",
      ifsc: "HDFC0001234",
      upiId: null,
    });
  });

  it("refuses someone else's or a removed method as not found", async () => {
    const later = new Date("2026-12-25T00:00:00.000Z");
    const m = await payout.add(bank);
    await expect(payout.getUsable(TX, "u2", m.id, later)).rejects.toThrow(
      NotFoundError,
    );
    await payout.remove({ userId: "u1", id: m.id });
    await expect(payout.getUsable(TX, "u1", m.id, later)).rejects.toThrow(
      NotFoundError,
    );
  });
});
