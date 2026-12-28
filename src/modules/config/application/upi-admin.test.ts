import { beforeEach, describe, expect, it } from "vitest";
import {
  ConflictError,
  NotFoundError,
  RateLimitedError,
  ValidationError,
} from "@/core/errors";
import { FakeUpi } from "./fake-upi";
import { makeUpiAdmin } from "./upi-admin";

const admin = { actorId: "admin_1", ip: "10.0.0.1", userAgent: "test" };
const valid = {
  ...admin,
  upiId: "myshop@okaxis",
  payeeName: "My Shop",
  dailyCapPaise: 5_000_000n,
};

let world: FakeUpi;
let upi: ReturnType<typeof makeUpiAdmin>;

beforeEach(() => {
  world = new FakeUpi();
  upi = makeUpiAdmin(world);
});

describe("add", () => {
  it("stores the UPI ID lowercase and switched on, with one audit entry", async () => {
    const a = await upi.add({
      ...valid,
      upiId: "  MyShop@OkAxis ",
      payeeName: " My Shop ",
    });

    expect(a).toMatchObject({
      upiId: "myshop@okaxis",
      payeeName: "My Shop",
      dailyCapPaise: 5_000_000n,
      active: true,
    });
    expect(world.state.audits).toEqual([
      {
        actorId: "admin_1",
        action: "upi.add",
        entityType: "upi_account",
        entityId: a.id,
        before: undefined,
        after: {
          upiId: "myshop@okaxis",
          payeeName: "My Shop",
          dailyCapPaise: 5_000_000n,
          active: true,
        },
        ip: "10.0.0.1",
        userAgent: "test",
      },
    ]);
  });

  it.each([
    ["a bad UPI ID", { upiId: "myshop@" }],
    ["a 1-character name", { payeeName: "A" }],
    ["a 51-character name", { payeeName: "A".repeat(51) }],
    ["a limit of ₹99.99", { dailyCapPaise: 9_999n }],
    ["a limit of ₹1,00,00,000.01", { dailyCapPaise: 1_000_000_001n }],
  ])("refuses %s and saves nothing", async (_, change) => {
    await expect(upi.add({ ...valid, ...change })).rejects.toThrow(
      ValidationError,
    );
    expect(world.state.accounts.size).toBe(0);
    expect(world.state.audits).toHaveLength(0);
  });

  it("accepts the limit edges ₹100 and ₹1,00,00,000", async () => {
    await upi.add({ ...valid, upiId: "shop.a@okaxis", dailyCapPaise: 10_000n });
    await upi.add({
      ...valid,
      upiId: "shop.b@okaxis",
      dailyCapPaise: 1_000_000_000n,
    });
    expect(world.state.accounts.size).toBe(2);
  });

  it("refuses the same UPI ID in different case and leaves no stray audit entry", async () => {
    await upi.add(valid);
    await expect(upi.add({ ...valid, upiId: "MYSHOP@okaxis" })).rejects.toThrow(
      ConflictError,
    );
    expect(world.state.accounts.size).toBe(1);
    expect(world.state.audits).toHaveLength(1);
  });
});

describe("setActive", () => {
  it("logs switching off then on, with before and after", async () => {
    const { id } = await upi.add(valid);

    await upi.setActive({ ...admin, id, active: false });
    const back = await upi.setActive({ ...admin, id, active: true });

    expect(back.active).toBe(true);
    expect(
      world.state.audits.slice(1).map((e) => [e.action, e.before, e.after]),
    ).toEqual([
      ["upi.disable", { active: true }, { active: false }],
      ["upi.enable", { active: false }, { active: true }],
    ]);
  });

  it("writes nothing when the ID is already in that state", async () => {
    const { id } = await upi.add(valid);
    await upi.setActive({ ...admin, id, active: false });

    await upi.setActive({ ...admin, id, active: false });

    expect(world.state.audits).toHaveLength(2); // add + one disable
  });

  it("refuses an unknown ID", async () => {
    await expect(
      upi.setActive({ ...admin, id: "nope", active: false }),
    ).rejects.toThrow(NotFoundError);
  });
});

describe("setCap", () => {
  it("changes the limit and logs before and after", async () => {
    const { id } = await upi.add(valid);

    const a = await upi.setCap({ ...admin, id, dailyCapPaise: 2_000_000n });

    expect(a.dailyCapPaise).toBe(2_000_000n);
    expect(world.state.audits[1]).toMatchObject({
      action: "upi.cap",
      before: { dailyCapPaise: 5_000_000n },
      after: { dailyCapPaise: 2_000_000n },
    });
  });

  it("refuses a limit out of range", async () => {
    const { id } = await upi.add(valid);
    await expect(
      upi.setCap({ ...admin, id, dailyCapPaise: 0n }),
    ).rejects.toThrow(ValidationError);
    expect(world.state.accounts.get(id)?.dailyCapPaise).toBe(5_000_000n);
  });
});

describe("rename", () => {
  it("changes the payee name, trimmed, and logs before and after", async () => {
    const { id } = await upi.add(valid);

    const a = await upi.rename({ ...admin, id, payeeName: "  Vashu Sharma " });

    expect(a.payeeName).toBe("Vashu Sharma");
    expect(world.state.audits[1]).toMatchObject({
      action: "upi.rename",
      entityId: id,
      before: { payeeName: "My Shop" },
      after: { payeeName: "Vashu Sharma" },
    });
  });

  it("writes nothing when the name is unchanged", async () => {
    const { id } = await upi.add(valid);
    await upi.rename({ ...admin, id, payeeName: "My Shop " });
    expect(world.state.audits).toHaveLength(1);
  });

  it("refuses a name under 2 or over 50 characters, saving nothing", async () => {
    const { id } = await upi.add(valid);
    for (const payeeName of ["A", "x".repeat(51)])
      await expect(upi.rename({ ...admin, id, payeeName })).rejects.toThrow(
        new ValidationError("Payee name must be 2–50 characters"),
      );
    expect(world.state.accounts.get(id)?.payeeName).toBe("My Shop");
    expect(world.state.audits).toHaveLength(1);
  });

  it("refuses an unknown ID", async () => {
    await expect(
      upi.rename({ ...admin, id: "nope", payeeName: "Vashu Sharma" }),
    ).rejects.toThrow(NotFoundError);
  });
});

describe("remove (C8)", () => {
  async function offId() {
    const { id } = await upi.add(valid);
    await upi.setActive({ ...admin, id, active: false });
    return id;
  }

  it("removes an ID that's off, with one audit entry", async () => {
    const id = await offId();
    const a = await upi.remove({ ...admin, id });

    expect(a.removedAt).toBeInstanceOf(Date);
    expect(world.state.audits.at(-1)).toMatchObject({
      action: "upi.remove",
      entityId: id,
      before: { removed: false },
      after: { removed: true },
    });
  });

  it("refuses an ID that's still on, saving nothing", async () => {
    const { id } = await upi.add(valid);
    await expect(upi.remove({ ...admin, id })).rejects.toThrow(
      new ValidationError("Switch it off before removing it"),
    );
    expect(world.state.accounts.get(id)?.removedAt).toBeNull();
    expect(world.state.audits).toHaveLength(1);
  });

  it("removing twice is a no-op with no second audit entry", async () => {
    const id = await offId();
    await upi.remove({ ...admin, id });
    await upi.remove({ ...admin, id });
    expect(
      world.state.audits.filter((e) => e.action === "upi.remove"),
    ).toHaveLength(1);
  });

  it("a removed ID can't be switched on, re-limited, renamed or added again", async () => {
    const id = await offId();
    await upi.remove({ ...admin, id });

    await expect(upi.setActive({ ...admin, id, active: true })).rejects.toThrow(
      new ValidationError("This UPI ID was removed"),
    );
    await expect(
      upi.setCap({ ...admin, id, dailyCapPaise: 2_000_000n }),
    ).rejects.toThrow(new ValidationError("This UPI ID was removed"));
    await expect(
      upi.rename({ ...admin, id, payeeName: "Vashu Sharma" }),
    ).rejects.toThrow(new ValidationError("This UPI ID was removed"));
    await expect(upi.add(valid)).rejects.toThrow(
      new ConflictError(
        "This UPI ID was removed earlier. Restore it from the Removed list.",
      ),
    );
  });

  it("an unknown ID is not found", async () => {
    await expect(upi.remove({ ...admin, id: "nope" })).rejects.toThrow(
      NotFoundError,
    );
  });
});

describe("restore", () => {
  async function removedId() {
    const { id } = await upi.add(valid);
    await upi.setActive({ ...admin, id, active: false });
    await upi.remove({ ...admin, id });
    return id;
  }

  it("brings a removed ID back switched off, with one audit entry", async () => {
    const id = await removedId();

    const a = await upi.restore({ ...admin, id });

    expect(a.removedAt).toBeNull();
    expect(a.active).toBe(false);
    expect(world.state.audits.at(-1)).toMatchObject({
      action: "upi.restore",
      entityId: id,
      before: { removed: true },
      after: { removed: false },
    });
  });

  it("a restored ID can be renamed and switched on again", async () => {
    const id = await removedId();
    await upi.restore({ ...admin, id });

    await upi.rename({ ...admin, id, payeeName: "Vashu Sharma" });
    const a = await upi.setActive({ ...admin, id, active: true });

    expect(a).toMatchObject({ payeeName: "Vashu Sharma", active: true });
  });

  it("restoring an ID that isn't removed changes and logs nothing", async () => {
    const { id } = await upi.add(valid);
    await upi.restore({ ...admin, id });
    expect(world.state.audits).toHaveLength(1);
  });

  it("refuses an unknown ID", async () => {
    await expect(upi.restore({ ...admin, id: "nope" })).rejects.toThrow(
      NotFoundError,
    );
  });
});

describe("rate limit", () => {
  it("blocks every action before anything is saved", async () => {
    const { id } = await upi.add(valid);
    world.blocked = true;

    await expect(upi.add({ ...valid, upiId: "other@okaxis" })).rejects.toThrow(
      RateLimitedError,
    );
    await expect(
      upi.setActive({ ...admin, id, active: false }),
    ).rejects.toThrow(RateLimitedError);
    await expect(
      upi.setCap({ ...admin, id, dailyCapPaise: 2_000_000n }),
    ).rejects.toThrow(RateLimitedError);
    await expect(
      upi.rename({ ...admin, id, payeeName: "Vashu Sharma" }),
    ).rejects.toThrow(RateLimitedError);
    await expect(upi.restore({ ...admin, id })).rejects.toThrow(
      RateLimitedError,
    );

    expect(world.state.accounts.size).toBe(1);
    expect(world.state.accounts.get(id)?.active).toBe(true);
    expect(world.state.audits).toHaveLength(1);
  });
});
