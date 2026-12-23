import { beforeEach, describe, expect, it } from "vitest";
import {
  ForbiddenError,
  InvalidTransitionError,
  NotFoundError,
  RateLimitedError,
} from "@/core/errors";
import { makeApproveDeposit } from "./approve-deposit";
import { FakeWorld } from "./fake-world";

let w: FakeWorld;
let approve: ReturnType<typeof makeApproveDeposit>;
beforeEach(() => {
  w = new FakeWorld();
  approve = makeApproveDeposit(w);
});

const underReview = () =>
  w.seed({
    userId: "u1",
    status: "UNDER_REVIEW",
    utr: "402188361170",
    rpAmount: 1_500n,
    inrPaise: 150_000n,
  });

describe("approveDeposit", () => {
  it("approves, credits the RP from the order row, audits and notifies", async () => {
    const d = underReview();

    await approve({
      actorId: "admin1",
      depositId: d.id,
      ip: "203.0.113.7",
      userAgent: "ua",
    });

    expect(w.deposit(d.id)).toMatchObject({
      status: "APPROVED",
      reviewedById: "admin1",
      reviewedAt: w.clock,
    });
    expect(w.state.credits).toEqual([
      { userId: "u1", amount: 1_500n, depositId: d.id, actorId: "admin1" },
    ]);
    expect(w.state.audits).toEqual([
      {
        actorId: "admin1",
        action: "deposit.approve",
        entityType: "deposit",
        entityId: d.id,
        before: { status: "UNDER_REVIEW" },
        after: {
          status: "APPROVED",
          rpAmount: 1_500n,
          inrPaise: 150_000n,
          utr: "402188361170",
        },
        ip: "203.0.113.7",
        userAgent: "ua",
      },
    ]);
    expect(w.state.notes).toEqual([
      {
        userId: "u1",
        title: "RP added",
        body: `1,500 RP credited for your ₹1,500.00 payment (order ${d.reference}).`,
        href: `/buy/${d.id}`,
      },
    ]);
  });

  it("a second approve is a no-op: 'already reviewed', and the RP is credited once", async () => {
    const d = underReview();
    await approve({ actorId: "admin1", depositId: d.id });

    await expect(
      approve({ actorId: "admin2", depositId: d.id }),
    ).rejects.toThrow(
      new InvalidTransitionError("This order was already reviewed"),
    );
    expect(w.state.credits).toHaveLength(1);
    expect(w.state.audits).toHaveLength(1);
    expect(w.deposit(d.id).reviewedById).toBe("admin1");
  });

  it("can't approve an order that has no UTR yet", async () => {
    const d = w.seed({ userId: "u1" });
    await expect(
      approve({ actorId: "admin1", depositId: d.id }),
    ).rejects.toThrow("This order is still waiting for payment");
    expect(w.state.credits).toHaveLength(0);
  });

  it("reports an unknown order as not found", async () => {
    await expect(
      approve({ actorId: "admin1", depositId: "nope" }),
    ).rejects.toThrow(NotFoundError);
  });

  it("is all-or-nothing: if the notification fails, nothing is approved, credited or audited", async () => {
    const d = underReview();
    w.failNotify = true;

    await expect(
      approve({ actorId: "admin1", depositId: d.id }),
    ).rejects.toThrow("notification insert failed");
    expect(w.deposit(d.id).status).toBe("UNDER_REVIEW");
    expect(w.state.credits).toHaveLength(0);
    expect(w.state.audits).toHaveLength(0);
  });

  it("an admin can't approve their own deposit (D13)", async () => {
    const d = underReview(); // owned by u1
    await expect(approve({ actorId: "u1", depositId: d.id })).rejects.toThrow(
      new ForbiddenError(
        "You can't review your own deposit. Ask another admin.",
      ),
    );
    expect(w.deposit(d.id).status).toBe("UNDER_REVIEW");
    expect(w.state.credits).toHaveLength(0);
    expect(w.state.audits).toHaveLength(0);
  });

  it("is rate limited per admin before touching the order", async () => {
    const d = underReview();
    w.blockedKeys.add("deposit:review:admin1");
    await expect(
      approve({ actorId: "admin1", depositId: d.id }),
    ).rejects.toThrow(RateLimitedError);
    expect(w.deposit(d.id).status).toBe("UNDER_REVIEW");
  });
});
