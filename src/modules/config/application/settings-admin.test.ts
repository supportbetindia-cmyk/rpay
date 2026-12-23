import { beforeEach, describe, expect, it } from "vitest";
import { RateLimitedError, ValidationError } from "@/core/errors";
import { rate } from "@/core/money";
import { FakeSettings } from "./fake-settings";
import { makeSettingsAdmin } from "./settings-admin";

const admin = { actorId: "admin_1", ip: "10.0.0.1", userAgent: "test" };

let world: FakeSettings;
let settings: ReturnType<typeof makeSettingsAdmin>;

beforeEach(() => {
  world = new FakeSettings();
  world.state.rates.push({
    id: "seed",
    buy: rate(10_000n),
    sell: rate(9_500n),
  });
  settings = makeSettingsAdmin(world);
});

describe("setRate", () => {
  it("adds a new rate row and one audit entry with before and after", async () => {
    const r = await settings.setRate({ ...admin, buy: "1.05", sell: "0.9800" });

    expect(r).toMatchObject({ buy: 10_500n, sell: 9_800n });
    expect(world.state.rates).toHaveLength(2); // the seed row stays as history (P5)
    expect(world.state.audits).toEqual([
      {
        actorId: "admin_1",
        action: "rate.set",
        entityType: "rate",
        entityId: r.id,
        before: { buy: "1.0000", sell: "0.9500" },
        after: { buy: "1.0500", sell: "0.9800" },
        ip: "10.0.0.1",
        userAgent: "test",
      },
    ]);
  });

  it("writes nothing when the rates are unchanged (P8)", async () => {
    const r = await settings.setRate({ ...admin, buy: "1.0000", sell: "0.95" });
    expect(r.id).toBe("seed");
    expect(world.state.rates).toHaveLength(1);
    expect(world.state.audits).toEqual([]);
  });

  it("works before any rate exists (no before in the audit)", async () => {
    world.state.rates = [];
    await settings.setRate({ ...admin, buy: "1", sell: "1" });
    expect(world.state.audits[0]?.before).toBeUndefined();
  });

  it.each([
    ["sell above buy", "1.0000", "1.0001", "can't be higher"],
    ["5 decimals", "1.00001", "0.9", "Invalid rate"],
    ["zero", "0", "0", "positive"],
    ["negative", "-1", "0.5", "Invalid rate"],
    ["above ₹10,000", "10000.0001", "1", "at most ₹10,000"],
    ["not a number", "abc", "1", "Invalid rate"],
  ])("refuses %s", async (_name, buy, sell, message) => {
    await expect(settings.setRate({ ...admin, buy, sell })).rejects.toThrow(
      ValidationError,
    );
    await expect(settings.setRate({ ...admin, buy, sell })).rejects.toThrow(
      message,
    );
    expect(world.state.rates).toHaveLength(1);
  });

  it("accepts exactly ₹10,000 and equal buy/sell", async () => {
    await expect(
      settings.setRate({ ...admin, buy: "10000", sell: "10000.0000" }),
    ).resolves.toMatchObject({ buy: 100_000_000n });
  });

  it("is rate limited before touching anything", async () => {
    world.blocked = true;
    await expect(
      settings.setRate({ ...admin, buy: "2", sell: "1" }),
    ).rejects.toThrow(RateLimitedError);
    expect(world.state.rates).toHaveLength(1);
  });

  it("rolls the rate back when the audit row fails", async () => {
    world.failAudit = true;
    await expect(
      settings.setRate({ ...admin, buy: "2", sell: "1" }),
    ).rejects.toThrow("audit insert failed");
    expect(world.state.rates).toHaveLength(1);
  });
});

describe("setPause", () => {
  it("pauses and resumes with one audit entry each", async () => {
    await settings.setPause({ ...admin, side: "sell", paused: true });
    expect(world.state.paused).toEqual({ selling_paused: true });
    await settings.setPause({ ...admin, side: "sell", paused: false });

    expect(
      world.state.audits.map((a) => [a.action, a.entityId, a.after]),
    ).toEqual([
      ["setting.selling_paused", "selling_paused", { paused: true }],
      ["setting.selling_paused", "selling_paused", { paused: false }],
    ]);
  });

  it("writes nothing when already in that state (P8)", async () => {
    await settings.setPause({ ...admin, side: "buy", paused: false }); // missing row = not paused
    await settings.setPause({ ...admin, side: "buy", paused: true });
    await settings.setPause({ ...admin, side: "buy", paused: true });
    expect(world.state.audits).toHaveLength(1);
  });

  it("keeps buying and selling separate", async () => {
    await settings.setPause({ ...admin, side: "buy", paused: true });
    expect(world.state.paused.selling_paused).toBeUndefined();
  });

  it("is rate limited", async () => {
    world.blocked = true;
    await expect(
      settings.setPause({ ...admin, side: "buy", paused: true }),
    ).rejects.toThrow(RateLimitedError);
    expect(world.state.paused).toEqual({});
  });
});
