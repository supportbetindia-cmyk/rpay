import { beforeEach, describe, expect, it } from "vitest";
import {
  ForbiddenError,
  InvalidTransitionError,
  NotFoundError,
  RateLimitedError,
  UnavailableError,
  ValidationError,
} from "@/core/errors";
import { FakeUsers } from "./fake-users";
import { makeManageUser } from "./manage-user";

const ADMIN = {
  actorId: "admin_1",
  actorRole: "ADMIN" as const,
  ip: "10.0.0.1",
  userAgent: "test",
};

let world: FakeUsers;
let manage: ReturnType<typeof makeManageUser>;

beforeEach(() => {
  world = new FakeUsers();
  world.add("admin_1", "ADMIN");
  world.add("u1", null); // Better Auth default: null = USER
  world.add("fin", "FINANCE");
  world.add("adm2", "ADMIN");
  world.add("boss", "SUPER_ADMIN");
  manage = makeManageUser(world);
});

describe("suspend", () => {
  it("bans with the reason, writes one audit row, then signs them out everywhere", async () => {
    await manage.suspend({
      ...ADMIN,
      userId: "u1",
      reason: "  chargeback fraud ",
    });

    expect(world.user("u1")).toMatchObject({
      banned: true,
      banReason: "chargeback fraud",
      banExpires: null,
    });
    expect(world.state.audits).toEqual([
      {
        actorId: "admin_1",
        action: "user.suspend",
        entityType: "user",
        entityId: "u1",
        before: { banned: false },
        after: { banned: true, banReason: "chargeback fraud" },
        ip: "10.0.0.1",
        userAgent: "test",
      },
    ]);
    expect(world.revoked).toEqual(["u1"]);
  });

  it("already suspended: no change, no audit, but signs out again (the safe retry)", async () => {
    world.add("u2", "USER", true);
    await manage.suspend({ ...ADMIN, userId: "u2", reason: "again" });
    expect(world.state.audits).toEqual([]);
    expect(world.user("u2").banReason).toBe("earlier");
    expect(world.revoked).toEqual(["u2"]);
  });

  it.each(["", "  ab ", "x".repeat(501)])(
    "refuses the reason %j",
    async (reason) => {
      await expect(
        manage.suspend({ ...ADMIN, userId: "u1", reason }),
      ).rejects.toThrow(ValidationError);
      expect(world.user("u1").banned).toBe(false);
    },
  );

  it("sign-out failing keeps the change and says to press again", async () => {
    world.failRevoke = true;
    await expect(
      manage.suspend({ ...ADMIN, userId: "u1", reason: "fraud" }),
    ).rejects.toThrow(UnavailableError);
    await expect(
      manage.suspend({ ...ADMIN, userId: "u1", reason: "fraud" }),
    ).rejects.toThrow("Saved, but signing them out failed. Press again.");
    expect(world.user("u1").banned).toBe(true);
    expect(world.state.audits).toHaveLength(1);
  });
});

describe("unsuspend", () => {
  it("clears the ban with an audit row and signs nobody out", async () => {
    world.add("u2", "USER", true);
    await manage.unsuspend({ ...ADMIN, userId: "u2" });
    expect(world.user("u2")).toMatchObject({ banned: false, banReason: null });
    expect(
      world.state.audits.map((a) => [a.action, a.before, a.after]),
    ).toEqual([["user.unsuspend", { banned: true }, { banned: false }]]);
    expect(world.revoked).toEqual([]);
  });

  it("not suspended: nothing happens", async () => {
    await manage.unsuspend({ ...ADMIN, userId: "u1" });
    expect(world.state.audits).toEqual([]);
  });
});

describe("setRole", () => {
  it("changes the role with before/after in the audit, then signs them out", async () => {
    await manage.setRole({ ...ADMIN, userId: "u1", role: "FINANCE" });
    expect(world.user("u1").role).toBe("FINANCE");
    expect(
      world.state.audits.map((a) => [a.action, a.before, a.after]),
    ).toEqual([["user.role", { role: "USER" }, { role: "FINANCE" }]]);
    expect(world.revoked).toEqual(["u1"]);
  });

  it("same role (null counts as USER): no audit row", async () => {
    await manage.setRole({ ...ADMIN, userId: "u1", role: "USER" });
    expect(world.state.audits).toEqual([]);
  });

  it("SUPER_ADMIN can make and unmake an ADMIN", async () => {
    const boss = {
      ...ADMIN,
      actorId: "boss",
      actorRole: "SUPER_ADMIN" as const,
    };
    await manage.setRole({ ...boss, userId: "u1", role: "ADMIN" });
    await manage.setRole({ ...boss, userId: "adm2", role: "USER" });
    expect([world.user("u1").role, world.user("adm2").role]).toEqual([
      "ADMIN",
      "USER",
    ]);
  });
});

describe("refusals (rank rule P3)", () => {
  it.each([
    ["an equal rank", "adm2", "USER"],
    ["a higher rank", "boss", "USER"],
    ["giving your own rank", "fin", "ADMIN"],
    ["giving a higher rank", "u1", "SUPER_ADMIN"],
  ] as const)("ADMIN can't touch %s", async (_name, userId, role) => {
    await expect(manage.setRole({ ...ADMIN, userId, role })).rejects.toThrow(
      "You can only manage people below your role",
    );
    expect(world.state.audits).toEqual([]);
    expect(world.revoked).toEqual([]);
  });

  it("can't suspend an equal or higher rank", async () => {
    await expect(
      manage.suspend({ ...ADMIN, userId: "adm2", reason: "nope" }),
    ).rejects.toThrow(ForbiddenError);
    expect(world.user("adm2").banned).toBe(false);
  });

  it("can't change yourself, even as SUPER_ADMIN", async () => {
    const boss = {
      ...ADMIN,
      actorId: "boss",
      actorRole: "SUPER_ADMIN" as const,
    };
    await expect(
      manage.setRole({ ...boss, userId: "boss", role: "USER" }),
    ).rejects.toThrow("You can't change your own account");
    await expect(
      manage.suspend({ ...boss, userId: "boss", reason: "test" }),
    ).rejects.toThrow(ForbiddenError);
  });

  it("unknown user → not found; unknown role string → refused", async () => {
    await expect(
      manage.unsuspend({ ...ADMIN, userId: "ghost" }),
    ).rejects.toThrow(NotFoundError);
    world.add("odd", "OWNER");
    await expect(
      manage.setRole({ ...ADMIN, userId: "odd", role: "USER" }),
    ).rejects.toThrow(ValidationError);
  });
});

describe("races and limits", () => {
  it("someone else changed the user since the read → 'just changed', nothing saved", async () => {
    world.raceOnUpdate = true;
    await expect(
      manage.setRole({ ...ADMIN, userId: "u1", role: "SUPPORT" }),
    ).rejects.toThrow(InvalidTransitionError);
    expect(world.state.audits).toEqual([]);
    expect(world.revoked).toEqual([]);
  });

  it("is rate limited before reading anything", async () => {
    world.blocked = true;
    await expect(
      manage.suspend({ ...ADMIN, userId: "u1", reason: "fraud" }),
    ).rejects.toThrow(RateLimitedError);
    expect(world.user("u1").banned).toBe(false);
  });
});
