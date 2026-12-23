import { beforeEach, describe, expect, it } from "vitest";
import {
  ForbiddenError,
  ConflictError,
  InvalidTransitionError,
  ValidationError,
} from "@/core/errors";
import { makeApproveDeposit } from "./approve-deposit";
import { FakeWorld } from "./fake-world";
import { makeRejectDeposit } from "./reject-deposit";
import { makeSubmitUtr } from "./submit-utr";

let w: FakeWorld;
let reject: ReturnType<typeof makeRejectDeposit>;
beforeEach(() => {
  w = new FakeWorld();
  reject = makeRejectDeposit(w);
});

const underReview = () =>
  w.seed({ userId: "u1", status: "UNDER_REVIEW", utr: "402188361170" });

describe("rejectDeposit", () => {
  it("rejects with the trimmed reason, audits and notifies, and moves no money", async () => {
    const d = underReview();

    await reject({
      actorId: "admin1",
      depositId: d.id,
      reason: "  No such payment on statement  ",
    });

    expect(w.deposit(d.id)).toMatchObject({
      status: "REJECTED",
      rejectReason: "No such payment on statement",
      reviewedById: "admin1",
    });
    expect(w.state.credits).toHaveLength(0);
    expect(w.state.audits[0]).toMatchObject({
      action: "deposit.reject",
      after: {
        status: "REJECTED",
        rejectReason: "No such payment on statement",
        utr: "402188361170",
      },
    });
    expect(w.state.notes[0]).toMatchObject({
      userId: "u1",
      title: "Payment not confirmed",
      body: `Your ₹500.00 order ${d.reference} was rejected: No such payment on statement`,
    });
  });

  it.each(["", "  ab  ", "x".repeat(501)])(
    "requires a 3–500 character reason (%#)",
    async (reason) => {
      const d = underReview();
      await expect(
        reject({ actorId: "admin1", depositId: d.id, reason }),
      ).rejects.toThrow(ValidationError);
      expect(w.deposit(d.id).status).toBe("UNDER_REVIEW");
    },
  );

  it("an admin can't reject their own deposit either (D13)", async () => {
    const d = underReview(); // owned by u1
    await expect(
      reject({ actorId: "u1", depositId: d.id, reason: "Changed my mind" }),
    ).rejects.toThrow(ForbiddenError);
    expect(w.deposit(d.id).status).toBe("UNDER_REVIEW");
  });

  it("a rejected order can't be approved afterwards", async () => {
    const d = underReview();
    await reject({
      actorId: "admin1",
      depositId: d.id,
      reason: "Amount mismatch",
    });
    await expect(
      makeApproveDeposit(w)({ actorId: "admin2", depositId: d.id }),
    ).rejects.toThrow(InvalidTransitionError);
    expect(w.state.credits).toHaveLength(0);
  });

  it("the rejected UTR stays burned: another order can't use it (Q5)", async () => {
    const d = underReview();
    await reject({
      actorId: "admin1",
      depositId: d.id,
      reason: "Amount mismatch",
    });
    const next = w.seed({ userId: "u1" });
    await expect(
      makeSubmitUtr(w)({
        userId: "u1",
        depositId: next.id,
        utr: "402188361170",
      }),
    ).rejects.toThrow(ConflictError);
  });
});
