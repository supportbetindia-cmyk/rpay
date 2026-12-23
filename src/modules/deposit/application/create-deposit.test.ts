import { beforeEach, describe, expect, it } from "vitest";
import {
  ConflictError,
  RateLimitedError,
  UnavailableError,
  ValidationError,
} from "@/core/errors";
import { rate } from "@/core/money";
import { makeCreateDeposit } from "./create-deposit";
import { FakeWorld } from "./fake-world";

let w: FakeWorld;
let create: ReturnType<typeof makeCreateDeposit>;
beforeEach(() => {
  w = new FakeWorld();
  create = makeCreateDeposit(w);
});

describe("createDeposit", () => {
  it("is refused while buying is paused, storing nothing (admin spec P7)", async () => {
    w.buyingPaused = true;
    await expect(
      create({ userId: "u1", amount: { rp: 500n } }),
    ).rejects.toThrow(UnavailableError);
    await expect(
      create({ userId: "u1", amount: { rp: 500n } }),
    ).rejects.toThrow("Buying is paused right now");
    expect(w.state.deposits.size).toBe(0);
  });

  it("stores the order with a snapshot of the rate, price and UPI ID, and a 24 h expiry", async () => {
    const d = await create({ userId: "u1", amount: { rp: 500n } });

    expect(d).toMatchObject({
      userId: "u1",
      status: "AWAITING_PAYMENT",
      rpAmount: 500n,
      inrPaise: 50_000n,
      rate: 10_000n,
      upiAccountId: "upi_a",
      createdAt: w.clock,
      expiresAt: new Date("2026-12-23T06:30:00.000Z"),
    });
  });

  it("converts an INR amount to whole RP and charges only for those RP", async () => {
    w.buyRate = rate(10_500n); // ₹1.05
    const d = await create({ userId: "u1", amount: { inrPaise: 50_000n } });
    expect(d.rpAmount).toBe(476n);
    expect(d.inrPaise).toBe(49_980n); // 476 × ₹1.05, not the ₹500 typed
  });

  it("rejects amounts outside ₹100–₹50,000 and stores nothing", async () => {
    await expect(create({ userId: "u1", amount: { rp: 99n } })).rejects.toThrow(
      "The minimum is ₹100.00",
    );
    await expect(
      create({ userId: "u1", amount: { rp: 50_001n } }),
    ).rejects.toThrow(ValidationError);
    expect(w.state.deposits.size).toBe(0);
  });

  it("counts today's open, under-review and approved orders toward the daily limit", async () => {
    const yesterday = new Date("2026-12-21T18:29:00.000Z"); // 23:59 IST the day before
    w.seed({ userId: "u1", status: "APPROVED", inrPaise: 2_000_000n });
    w.seed({ userId: "u1", status: "UNDER_REVIEW", inrPaise: 2_000_000n });
    w.seed({ userId: "u1", status: "REJECTED", inrPaise: 5_000_000n }); // not counted
    w.seed({ userId: "u1", status: "CANCELLED", inrPaise: 5_000_000n }); // not counted
    w.seed({
      userId: "u1",
      status: "APPROVED",
      inrPaise: 5_000_000n,
      createdAt: yesterday,
    });
    w.seed({ userId: "u2", status: "APPROVED", inrPaise: 5_000_000n }); // someone else

    await expect(
      create({ userId: "u1", amount: { rp: 10_001n } }),
    ).rejects.toThrow("You can buy ₹10,000.00 more today");
    await expect(
      create({ userId: "u1", amount: { rp: 10_000n } }),
    ).resolves.toMatchObject({
      inrPaise: 1_000_000n,
    });
  });

  it("allows only one open order, unless the old one has expired", async () => {
    const first = await create({ userId: "u1", amount: { rp: 500n } });
    await expect(
      create({ userId: "u1", amount: { rp: 500n } }),
    ).rejects.toThrow(ConflictError);

    w.clock = new Date(first.expiresAt.getTime()); // the old order's time is up
    const second = await create({ userId: "u1", amount: { rp: 500n } });

    expect(w.deposit(first.id).status).toBe("EXPIRED");
    expect(second.status).toBe("AWAITING_PAYMENT");
  });

  it("sends the order to the least used UPI ID with room left", async () => {
    w.accounts = [
      { id: "upi_a", dailyCapPaise: 50_000_000n },
      { id: "upi_b", dailyCapPaise: 50_000_000n },
    ];
    w.seed({
      userId: "u2",
      status: "APPROVED",
      inrPaise: 100_000n,
      upiAccountId: "upi_a",
    });
    expect(
      (await create({ userId: "u1", amount: { rp: 500n } })).upiAccountId,
    ).toBe("upi_b");
  });

  it("fails cleanly when no UPI ID has room or no rate is set", async () => {
    w.accounts = [];
    await expect(
      create({ userId: "u1", amount: { rp: 500n } }),
    ).rejects.toThrow(UnavailableError);

    w.config.getCurrentRate = async () => {
      throw new UnavailableError("Buying is unavailable right now");
    };
    await expect(
      create({ userId: "u1", amount: { rp: 500n } }),
    ).rejects.toThrow(UnavailableError);
    expect(w.state.deposits.size).toBe(0);
  });

  it("is rate limited per user before touching the database", async () => {
    w.blockedKeys.add("deposit:create:u1");
    await expect(
      create({ userId: "u1", amount: { rp: 500n } }),
    ).rejects.toThrow(RateLimitedError);
    expect(w.configCalls).toBe(0);
  });
});
