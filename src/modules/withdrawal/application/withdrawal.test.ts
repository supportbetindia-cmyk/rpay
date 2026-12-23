import { beforeEach, describe, expect, it } from "vitest";
import {
  ConflictError,
  ForbiddenError,
  InsufficientBalanceError,
  InvalidTransitionError,
  NotFoundError,
  RateLimitedError,
  UnavailableError,
  ValidationError,
} from "@/core/errors";
import { makeCancelWithdrawal } from "./cancel-withdrawal";
import { makeCreateWithdrawal } from "./create-withdrawal";
import { BANK, FakeWorld } from "./fake-world";
import { makeWithdrawalReview } from "./review";

const USER = "user_1";
const A = { actorId: "admin_a", ip: "10.0.0.1", userAgent: "t" };
const B = { actorId: "admin_b", ip: "10.0.0.2", userAgent: "t" };

let world: FakeWorld;
let create: ReturnType<typeof makeCreateWithdrawal>;
let cancel: ReturnType<typeof makeCancelWithdrawal>;
let review: ReturnType<typeof makeWithdrawalReview>;

beforeEach(() => {
  world = new FakeWorld();
  create = makeCreateWithdrawal(world);
  cancel = makeCancelWithdrawal(world);
  review = makeWithdrawalReview(world);
  world.balance(USER).available = 50_000n;
});

const sell = (rp = 300n) =>
  create({ userId: USER, rp, payoutMethodId: "pm_1" });
const bal = () => world.balance(USER);

describe("create", () => {
  it("snapshots rate and payout details and locks the RP, in one go", async () => {
    const w = await sell(300n);
    expect(w).toMatchObject({
      status: "PENDING",
      rpAmount: 300n,
      inrPaise: 28_500n, // 300 × ₹0.95
      rate: 9_500n,
      payoutSnapshot: BANK,
    });
    expect(bal()).toEqual({ available: 49_700n, locked: 300n });
    expect(world.state.moves).toEqual([
      { kind: "lock", withdrawalId: w.id, amount: 300n },
    ]);
  });

  it("can't sell locked RP: not enough available leaves nothing behind", async () => {
    world.balance(USER).available = 200n;
    world.balance(USER).locked = 5_000n;
    await expect(sell(300n)).rejects.toThrow(InsufficientBalanceError);
    expect(world.state.withdrawals.size).toBe(0);
    expect(bal()).toEqual({ available: 200n, locked: 5_000n });
  });

  it.each([
    ["below 100 RP", 99n],
    ["above ₹25,000", 26_317n], // 26,317 × 0.95 = ₹25,001.15
  ])("refuses %s", async (_, rp) => {
    world.balance(USER).available = 100_000n;
    await expect(sell(rp)).rejects.toThrow(ValidationError);
    expect(world.state.withdrawals.size).toBe(0);
  });

  it("counts today's sells toward the ₹25,000 daily limit", async () => {
    world.balance(USER).available = 100_000n;
    const first = await sell(20_000n); // ₹19,000
    await review.claim({ ...A, withdrawalId: first.id });
    await review.approve({ ...B, withdrawalId: first.id });
    await review.markPaid({
      ...A,
      withdrawalId: first.id,
      payoutRef: "402188361170",
    });
    await expect(sell(7_000n)).rejects.toThrow(
      "You can sell ₹6,000.00 more today",
    );
  });

  it("allows one open sell at a time", async () => {
    await sell();
    await expect(sell()).rejects.toThrow(ConflictError);
    expect(bal().locked).toBe(300n);
  });

  it("refuses someone else's payout method, or one still cooling, without locking", async () => {
    await expect(
      create({ userId: USER, rp: 300n, payoutMethodId: "pm_other" }),
    ).rejects.toThrow(NotFoundError);
    world.coolingIds.add("pm_1");
    await expect(sell()).rejects.toThrow("cooling");
    expect(bal()).toEqual({ available: 50_000n, locked: 0n });
  });

  it("is refused while selling is paused, leaving nothing behind (admin spec P7)", async () => {
    world.sellingPaused = true;
    await expect(sell()).rejects.toThrow(UnavailableError);
    await expect(sell()).rejects.toThrow("Selling is paused right now");
    expect(bal()).toEqual({ available: 50_000n, locked: 0n });
    expect(world.state.moves).toEqual([]);
  });

  it("pausing doesn't stop an open sell from being paid (decision 4)", async () => {
    const w = await sell(300n);
    world.sellingPaused = true;
    await review.claim({ ...A, withdrawalId: w.id });
    await review.markPaid({
      ...A,
      withdrawalId: w.id,
      payoutRef: "123456789012",
    });
    expect(bal()).toEqual({ available: 49_700n, locked: 0n });
  });

  it("is rate limited before anything happens", async () => {
    world.blockedKeys.add(`withdrawal:create:${USER}`);
    await expect(sell()).rejects.toThrow(RateLimitedError);
    expect(world.state.withdrawals.size).toBe(0);
  });
});

describe("cancel", () => {
  it("unlocks the RP while PENDING", async () => {
    const w = await sell();
    const c = await cancel({ userId: USER, withdrawalId: w.id });
    expect(c.status).toBe("CANCELLED");
    expect(c.closedAt).toEqual(world.clock);
    expect(bal()).toEqual({ available: 50_000n, locked: 0n });
  });

  it("is refused once an admin picked it up", async () => {
    const w = await sell();
    await review.claim({ ...A, withdrawalId: w.id });
    await expect(cancel({ userId: USER, withdrawalId: w.id })).rejects.toThrow(
      new InvalidTransitionError("An admin is already processing this sell"),
    );
    expect(bal().locked).toBe(300n);
  });

  it("treats someone else's sell as not found", async () => {
    const w = await sell();
    await expect(
      cancel({ userId: "user_2", withdrawalId: w.id }),
    ).rejects.toThrow(NotFoundError);
  });
});

describe("claim", () => {
  it("moves to PROCESSING with audit and notification", async () => {
    const w = await sell();
    const c = await review.claim({ ...A, withdrawalId: w.id });
    expect(c).toMatchObject({ status: "PROCESSING", claimedById: "admin_a" });
    expect(world.state.audits.map((a) => a.action)).toEqual([
      "withdrawal.claim",
    ]);
    expect(world.state.notes[0]?.title).toBe("Sell being processed");
  });

  it("can't be claimed twice, or by the owner", async () => {
    const w = await sell();
    await expect(
      review.claim({ ...A, actorId: USER, withdrawalId: w.id }),
    ).rejects.toThrow(ForbiddenError);
    await review.claim({ ...A, withdrawalId: w.id });
    await expect(review.claim({ ...B, withdrawalId: w.id })).rejects.toThrow(
      ForbiddenError,
    );
    expect(world.w(w.id).claimedById).toBe("admin_a");
  });
});

describe("mark paid", () => {
  it("debits the locked RP, with audit and notification (below ₹10,000: no second admin)", async () => {
    const w = await sell(300n);
    await review.claim({ ...A, withdrawalId: w.id });
    const p = await review.markPaid({
      ...A,
      withdrawalId: w.id,
      payoutRef: "4021 8836 1170",
    });
    expect(p).toMatchObject({ status: "PAID", payoutRef: "402188361170" });
    expect(bal()).toEqual({ available: 49_700n, locked: 0n });
    expect(world.state.moves.map((m) => m.kind)).toEqual(["lock", "debit"]);
    expect(world.state.audits.at(-1)?.action).toBe("withdrawal.paid");
    expect(world.state.notes.at(-1)?.title).toBe("Payout sent");
  });

  it("only the admin who picked it up can mark it paid", async () => {
    const w = await sell();
    await review.claim({ ...A, withdrawalId: w.id });
    await expect(
      review.markPaid({ ...B, withdrawalId: w.id, payoutRef: "402188361170" }),
    ).rejects.toThrow("Another admin picked this sell up");
    expect(world.w(w.id).status).toBe("PROCESSING");
  });

  it("from ₹10,000 needs a second admin's approval first", async () => {
    world.balance(USER).available = 100_000n;
    const w = await sell(10_527n); // ₹10,000.65
    await review.claim({ ...A, withdrawalId: w.id });
    await expect(
      review.markPaid({ ...A, withdrawalId: w.id, payoutRef: "402188361170" }),
    ).rejects.toThrow("A second admin must approve");
    await review.approve({ ...B, withdrawalId: w.id });
    await expect(
      review.markPaid({ ...A, withdrawalId: w.id, payoutRef: "402188361170" }),
    ).resolves.toMatchObject({ status: "PAID", approvedById: "admin_b" });
  });

  it("refuses a malformed or already-used payout reference", async () => {
    await expect(
      review.markPaid({ ...A, withdrawalId: "wd_x", payoutRef: "12-34" }),
    ).rejects.toThrow(ValidationError);
    const w = await sell();
    await review.claim({ ...A, withdrawalId: w.id });
    world.state.withdrawals.set("wd_old", {
      ...world.w(w.id),
      id: "wd_old",
      status: "PAID",
      payoutRef: "402188361170",
    });
    await expect(
      review.markPaid({ ...A, withdrawalId: w.id, payoutRef: "402188361170" }),
    ).rejects.toThrow(ConflictError);
  });

  it("is all-or-nothing: a failing notification undoes the status change and the debit", async () => {
    const w = await sell();
    await review.claim({ ...A, withdrawalId: w.id });
    world.failNotify = true;
    await expect(
      review.markPaid({ ...A, withdrawalId: w.id, payoutRef: "402188361170" }),
    ).rejects.toThrow("notification insert failed");
    expect(world.w(w.id).status).toBe("PROCESSING");
    expect(bal().locked).toBe(300n);
    expect(world.state.moves.map((m) => m.kind)).toEqual(["lock"]);
  });

  it("a second mark-paid changes nothing", async () => {
    const w = await sell();
    await review.claim({ ...A, withdrawalId: w.id });
    await review.markPaid({
      ...A,
      withdrawalId: w.id,
      payoutRef: "402188361170",
    });
    await expect(
      review.markPaid({ ...A, withdrawalId: w.id, payoutRef: "402188361171" }),
    ).rejects.toThrow(new InvalidTransitionError("This sell was already paid"));
    expect(world.state.moves.filter((m) => m.kind === "debit")).toHaveLength(1);
  });
});

describe("approve", () => {
  it("is refused below ₹10,000, by the claimer, by the owner, and twice", async () => {
    world.balance(USER).available = 100_000n;
    const small = await sell(300n);
    await review.claim({ ...A, withdrawalId: small.id });
    await expect(
      review.approve({ ...B, withdrawalId: small.id }),
    ).rejects.toThrow("doesn't need a second admin");
    await review.reject({ ...A, withdrawalId: small.id, reason: "test" });

    const big = await sell(20_000n);
    await review.claim({ ...A, withdrawalId: big.id });
    await expect(
      review.approve({ ...A, withdrawalId: big.id }),
    ).rejects.toThrow("a different admin must approve");
    await expect(
      review.approve({ ...B, actorId: USER, withdrawalId: big.id }),
    ).rejects.toThrow("your own sell");
    await review.approve({ ...B, withdrawalId: big.id });
    await expect(
      review.approve({ ...B, withdrawalId: big.id }),
    ).rejects.toThrow("already approved");
    expect(
      world.state.audits.filter((a) => a.action === "withdrawal.approve"),
    ).toHaveLength(1);
  });
});

describe("reject", () => {
  it("from PENDING by any admin but the owner: unlocks, audits, tells the user", async () => {
    const w = await sell();
    await expect(
      review.reject({
        ...A,
        actorId: USER,
        withdrawalId: w.id,
        reason: "Nope",
      }),
    ).rejects.toThrow(ForbiddenError);
    const r = await review.reject({
      ...B,
      withdrawalId: w.id,
      reason: "Name mismatch",
    });
    expect(r).toMatchObject({
      status: "REJECTED",
      rejectReason: "Name mismatch",
      rejectedById: "admin_b",
    });
    expect(bal()).toEqual({ available: 50_000n, locked: 0n });
    expect(world.state.notes.at(-1)?.body).toContain("Name mismatch");
  });

  it("from PROCESSING only by the claimer", async () => {
    const w = await sell();
    await review.claim({ ...A, withdrawalId: w.id });
    await expect(
      review.reject({ ...B, withdrawalId: w.id, reason: "Bank down" }),
    ).rejects.toThrow("Another admin picked this sell up");
    await expect(
      review.reject({ ...A, withdrawalId: w.id, reason: "Bank down" }),
    ).resolves.toMatchObject({ status: "REJECTED" });
  });

  it("needs a reason, and can't undo a paid sell", async () => {
    const w = await sell();
    await expect(
      review.reject({ ...A, withdrawalId: w.id, reason: " x " }),
    ).rejects.toThrow(ValidationError);
    await review.claim({ ...A, withdrawalId: w.id });
    await review.markPaid({
      ...A,
      withdrawalId: w.id,
      payoutRef: "402188361170",
    });
    await expect(
      review.reject({ ...A, withdrawalId: w.id, reason: "Oops" }),
    ).rejects.toThrow(new InvalidTransitionError("This sell was already paid"));
    expect(world.state.moves.map((m) => m.kind)).toEqual(["lock", "debit"]);
  });
});

describe("release (hand back, admin spec P10)", () => {
  const C = { actorId: "admin_c", ip: "10.0.0.3", userAgent: "t" };

  it("the claimer hands it back: PENDING, claimer cleared, RP still locked, audited", async () => {
    const w = await sell(300n);
    await review.claim({ ...A, withdrawalId: w.id });
    const r = await review.release({
      ...A,
      withdrawalId: w.id,
      override: false,
    });

    expect(r).toMatchObject({
      status: "PENDING",
      claimedById: null,
      claimedAt: null,
    });
    expect(bal()).toEqual({ available: 49_700n, locked: 300n });
    expect(world.state.moves.map((m) => m.kind)).toEqual(["lock"]); // no wallet move
    expect(world.state.audits.at(-1)).toMatchObject({
      action: "withdrawal.release",
      actorId: "admin_a",
      before: {
        status: "PROCESSING",
        claimedById: "admin_a",
        approvedById: null,
      },
      after: { status: "PENDING" },
    });
  });

  it("clears a second-admin approval: the next claimer needs a fresh one", async () => {
    world.balance(USER).available = 100_000n;
    const w = await sell(10_527n); // ₹10,000.65
    await review.claim({ ...A, withdrawalId: w.id });
    await review.approve({ ...B, withdrawalId: w.id });
    await review.release({ ...A, withdrawalId: w.id, override: false });
    expect(world.w(w.id)).toMatchObject({
      approvedById: null,
      approvedAt: null,
    });

    await review.claim({ ...C, withdrawalId: w.id });
    await expect(
      review.markPaid({ ...C, withdrawalId: w.id, payoutRef: "402188361170" }),
    ).rejects.toThrow("A second admin must approve");
  });

  it("a FINANCE admin can't hand back someone else's pick-up", async () => {
    const w = await sell();
    await review.claim({ ...A, withdrawalId: w.id });
    await expect(
      review.release({ ...B, withdrawalId: w.id, override: false }),
    ).rejects.toThrow("Another admin picked this sell up");
    expect(world.w(w.id).claimedById).toBe("admin_a");
  });

  it("an ADMIN (override) can hand back anyone's pick-up", async () => {
    const w = await sell();
    await review.claim({ ...A, withdrawalId: w.id });
    await review.release({ ...B, withdrawalId: w.id, override: true });
    expect(world.w(w.id)).toMatchObject({
      status: "PENDING",
      claimedById: null,
    });
    expect(world.state.audits.at(-1)).toMatchObject({
      actorId: "admin_b",
      before: { claimedById: "admin_a" },
    });
  });

  it.each([
    ["waiting", async () => sell()],
    [
      "paid",
      async () => {
        const w = await sell();
        await review.claim({ ...A, withdrawalId: w.id });
        return review.markPaid({
          ...A,
          withdrawalId: w.id,
          payoutRef: "402188361170",
        });
      },
    ],
    [
      "rejected",
      async () => {
        const w = await sell();
        return review.reject({
          ...A,
          withdrawalId: w.id,
          reason: "bad account",
        });
      },
    ],
  ])("refuses a %s sell, even with override", async (_name, make) => {
    const w = await make();
    const before = structuredClone(world.w(w.id));
    await expect(
      review.release({ ...A, withdrawalId: w.id, override: true }),
    ).rejects.toThrow(InvalidTransitionError);
    expect(world.w(w.id)).toEqual(before);
  });

  it("refuses your own sell, even as ADMIN", async () => {
    world.balance("admin_b").available = 1_000n;
    world.payoutOwners.set("pm_b", "admin_b");
    const w = await create({
      userId: "admin_b",
      rp: 300n,
      payoutMethodId: "pm_b",
    });
    await review.claim({ ...A, withdrawalId: w.id });
    await expect(
      review.release({ ...B, withdrawalId: w.id, override: true }),
    ).rejects.toThrow("You can't handle your own sell");
  });

  it("once waiting again, the seller can cancel or another admin can pick it up", async () => {
    const w = await sell(300n);
    await review.claim({ ...A, withdrawalId: w.id });
    await review.release({ ...A, withdrawalId: w.id, override: false });
    await review.claim({ ...B, withdrawalId: w.id });
    await review.release({ ...B, withdrawalId: w.id, override: false });
    await cancel({ userId: USER, withdrawalId: w.id });
    expect(bal()).toEqual({ available: 50_000n, locked: 0n });
  });

  it("is rate limited before anything happens", async () => {
    const w = await sell();
    await review.claim({ ...A, withdrawalId: w.id });
    world.blockedKeys.add("withdrawal:review:admin_a");
    await expect(
      review.release({ ...A, withdrawalId: w.id, override: false }),
    ).rejects.toThrow(RateLimitedError);
    expect(world.w(w.id).status).toBe("PROCESSING");
  });
});
