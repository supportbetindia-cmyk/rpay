import { beforeEach, describe, expect, it } from "vitest";
import {
  ConflictError,
  InvalidTransitionError,
  NotFoundError,
  RateLimitedError,
  ValidationError,
} from "@/core/errors";
import { FakeWorld } from "./fake-world";
import { makeSubmitUtr } from "./submit-utr";

let w: FakeWorld;
let submit: ReturnType<typeof makeSubmitUtr>;
beforeEach(() => {
  w = new FakeWorld();
  submit = makeSubmitUtr(w);
});

describe("submitUtr", () => {
  it("normalizes the UTR and moves the order to UNDER_REVIEW", async () => {
    const d = w.seed({ userId: "u1" });

    const updated = await submit({
      userId: "u1",
      depositId: d.id,
      utr: "4021 8836 1170",
      appTxnId: "  T2612221234  ",
    });

    expect(updated).toMatchObject({
      status: "UNDER_REVIEW",
      utr: "402188361170",
      appTxnId: "T2612221234",
      submittedAt: w.clock,
    });
  });

  it("stores a blank app transaction ID as null", async () => {
    const d = w.seed({ userId: "u1" });
    await submit({
      userId: "u1",
      depositId: d.id,
      utr: "402188361170",
      appTxnId: "   ",
    });
    expect(w.deposit(d.id).appTxnId).toBeNull();
  });

  it("treats someone else's order as not found and leaves it untouched", async () => {
    const d = w.seed({ userId: "u2" });
    await expect(
      submit({ userId: "u1", depositId: d.id, utr: "402188361170" }),
    ).rejects.toThrow(NotFoundError);
    expect(w.deposit(d.id).status).toBe("AWAITING_PAYMENT");
  });

  it("refuses an expired order and saves it as EXPIRED even though the call fails", async () => {
    const d = w.seed({ userId: "u1" });
    w.clock = d.expiresAt;

    await expect(
      submit({ userId: "u1", depositId: d.id, utr: "402188361170" }),
    ).rejects.toThrow("This order expired. Start a new one.");
    expect(w.deposit(d.id).status).toBe("EXPIRED");
    expect(w.deposit(d.id).utr).toBeNull();
  });

  it("refuses a UTR already used on any order", async () => {
    w.seed({
      userId: "u2",
      status: "REJECTED",
      utr: "402188361170",
      rejectReason: "x",
    });
    const d = w.seed({ userId: "u1" });
    await expect(
      submit({ userId: "u1", depositId: d.id, utr: "4021-8836-1170" }),
    ).rejects.toThrow(ConflictError);
    expect(w.deposit(d.id).status).toBe("AWAITING_PAYMENT");
  });

  it("refuses a second submission on the same order", async () => {
    const d = w.seed({ userId: "u1" });
    await submit({ userId: "u1", depositId: d.id, utr: "402188361170" });
    await expect(
      submit({ userId: "u1", depositId: d.id, utr: "553901274466" }),
    ).rejects.toThrow(
      new InvalidTransitionError("This order is already being reviewed"),
    );
  });

  it("rejects a malformed UTR before touching the order", async () => {
    const d = w.seed({ userId: "u1" });
    await expect(
      submit({ userId: "u1", depositId: d.id, utr: "12345" }),
    ).rejects.toThrow(ValidationError);
    expect(w.deposit(d.id).status).toBe("AWAITING_PAYMENT");
  });

  it("is rate limited per user (also limits UTR guessing)", async () => {
    const d = w.seed({ userId: "u1" });
    w.blockedKeys.add("deposit:utr:u1");
    await expect(
      submit({ userId: "u1", depositId: d.id, utr: "402188361170" }),
    ).rejects.toThrow(RateLimitedError);
    expect(w.deposit(d.id).status).toBe("AWAITING_PAYMENT");
  });
});
