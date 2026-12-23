import { describe, expect, it, vi } from "vitest";
import { ForbiddenError, ReauthRequiredError } from "@/core/errors";
import type { Auth } from "../infrastructure/better-auth";
import { makeGuards } from "./guards";

const NOW = Date.parse("2026-12-23T10:00:00Z");
const minutesAgo = (m: number) => new Date(NOW - m * 60_000);

// Next's redirect() throws to stop rendering; the fake does the same so we can assert the target.
const { Redirect } = vi.hoisted(() => ({
  Redirect: class Redirect extends Error {
    constructor(readonly url: string) {
      super(`redirect ${url}`);
    }
  },
}));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Redirect(url);
  },
}));

const active = {
  name: "Asha Rao",
  emailVerified: true,
  phoneNumberVerified: true,
  banned: false,
  role: "USER" as string | null,
};

function guardsFor(
  user: Partial<typeof active> | null,
  sessionCreatedAt: Date | string = new Date(NOW),
) {
  const fakeAuth = {
    api: {
      getSession: async () =>
        user
          ? {
              user: { ...active, ...user },
              session: { createdAt: sessionCreatedAt },
            }
          : null,
    },
  };
  return makeGuards(fakeAuth as unknown as Auth);
}

async function redirectOf(promise: Promise<unknown>) {
  const error = await promise.catch((e: unknown) => e);
  return error instanceof Redirect ? error.url : error;
}

describe("requireUser", () => {
  it("sends a visitor without a session to /sign-in", async () => {
    expect(await redirectOf(guardsFor(null).requireUser())).toBe("/sign-in");
  });

  it("sends a banned user to the banned message", async () => {
    expect(await redirectOf(guardsFor({ banned: true }).requireUser())).toBe(
      "/sign-in?error=banned",
    );
  });

  it("sends an unfinished account to /onboarding", async () => {
    expect(await redirectOf(guardsFor({ name: "" }).requireUser())).toBe(
      "/onboarding",
    );
  });

  it("returns an active user", async () => {
    await expect(guardsFor({}).requireUser()).resolves.toMatchObject({
      name: "Asha Rao",
    });
  });
});

describe("requireRole", () => {
  it("allows the required role and higher", async () => {
    await expect(
      guardsFor({ role: "FINANCE" }).requireRole("FINANCE"),
    ).resolves.toBeTruthy();
    await expect(
      guardsFor({ role: "ADMIN" }).requireRole("FINANCE"),
    ).resolves.toBeTruthy();
  });

  it("forbids a lower role", async () => {
    await expect(
      guardsFor({ role: "SUPPORT" }).requireRole("FINANCE"),
    ).rejects.toThrow(ForbiddenError);
  });

  it("treats a missing role as USER", async () => {
    const guards = guardsFor({ role: null });
    await expect(guards.requireRole("USER")).resolves.toBeTruthy();
    await expect(guards.requireRole("SUPPORT")).rejects.toThrow(ForbiddenError);
  });

  it("forbids an unknown role string", async () => {
    await expect(
      guardsFor({ role: "OWNER" }).requireRole("USER"),
    ).rejects.toThrow(ForbiddenError);
  });

  it("checks the account before the role", async () => {
    expect(
      await redirectOf(
        guardsFor({ role: "SUPER_ADMIN", banned: true }).requireRole("USER"),
      ),
    ).toBe("/sign-in?error=banned");
  });
});

describe("requireRecentRole (admin spec P9)", () => {
  it("allows a session signed in 29 minutes ago", async () => {
    await expect(
      guardsFor({ role: "FINANCE" }, minutesAgo(29)).requireRecentRole(
        "FINANCE",
        NOW,
      ),
    ).resolves.toMatchObject({ role: "FINANCE" });
  });

  it("asks to sign in again after 31 minutes", async () => {
    await expect(
      guardsFor({ role: "ADMIN" }, minutesAgo(31)).requireRecentRole(
        "FINANCE",
        NOW,
      ),
    ).rejects.toThrow(ReauthRequiredError);
  });

  it("still forbids a lower role first, even with a fresh session", async () => {
    await expect(
      guardsFor({ role: "SUPPORT" }, minutesAgo(1)).requireRecentRole(
        "FINANCE",
        NOW,
      ),
    ).rejects.toThrow(ForbiddenError);
    await expect(
      guardsFor({ role: "SUPPORT" }, minutesAgo(60)).requireRecentRole(
        "FINANCE",
        NOW,
      ),
    ).rejects.toThrow(ForbiddenError);
  });

  it("reads createdAt sent as a string (from Redis)", async () => {
    const guards = (m: number) =>
      guardsFor({ role: "ADMIN" }, minutesAgo(m).toISOString());
    await expect(
      guards(5).requireRecentRole("ADMIN", NOW),
    ).resolves.toBeTruthy();
    await expect(guards(45).requireRecentRole("ADMIN", NOW)).rejects.toThrow(
      ReauthRequiredError,
    );
  });
});
