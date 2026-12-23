import { beforeEach, describe, expect, it } from "vitest";
import { InvalidTransitionError, NotFoundError } from "@/core/errors";
import { makeCancelDeposit } from "./cancel-deposit";
import { FakeWorld } from "./fake-world";

let w: FakeWorld;
let cancel: ReturnType<typeof makeCancelDeposit>;
beforeEach(() => {
  w = new FakeWorld();
  cancel = makeCancelDeposit(w);
});

describe("cancelDeposit", () => {
  it("cancels the user's open order", async () => {
    const d = w.seed({ userId: "u1" });
    await expect(
      cancel({ userId: "u1", depositId: d.id }),
    ).resolves.toMatchObject({
      status: "CANCELLED",
    });
  });

  it("can't cancel someone else's order", async () => {
    const d = w.seed({ userId: "u2" });
    await expect(cancel({ userId: "u1", depositId: d.id })).rejects.toThrow(
      NotFoundError,
    );
    expect(w.deposit(d.id).status).toBe("AWAITING_PAYMENT");
  });

  it("can't cancel once a UTR is submitted", async () => {
    const d = w.seed({
      userId: "u1",
      status: "UNDER_REVIEW",
      utr: "402188361170",
    });
    await expect(cancel({ userId: "u1", depositId: d.id })).rejects.toThrow(
      InvalidTransitionError,
    );
  });
});
