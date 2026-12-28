// Phase 6 verify: every admin action refuses a lower role on the server (ROADMAP row 6).
// Calls the real exported server actions with only the session faked. Every case is refused
// by a guard before any use case runs, so nothing reads or writes a database.
import "dotenv/config";
import { describe, expect, it, vi } from "vitest";
import { ROLES, type Role } from "@/core/roles";
import { auth } from "@/modules/auth";
import * as config from "@/modules/config/presentation/actions";
import * as deposit from "@/modules/deposit/presentation/actions";
import * as notification from "@/modules/notification/presentation/actions";
import * as payoutMethod from "@/modules/payout-method/presentation/actions";
import * as user from "@/modules/user/presentation/actions";
import * as withdrawal from "@/modules/withdrawal/presentation/actions";

vi.mock("next/headers", () => ({ headers: async () => new Headers() }));

type Action = (input: unknown) => Promise<unknown>;
const ACTIONS: Record<string, Action> = {
  ...config,
  ...deposit,
  ...notification,
  ...payoutMethod,
  ...user,
  ...withdrawal,
};

// Inputs must pass each action's Zod schema, or VALIDATION would answer before the guard.
const ADMIN_ACTIONS: Record<
  string,
  { min: Role; recent: boolean; input: unknown }
> = {
  addUpiAccountAction: {
    min: "ADMIN",
    recent: true,
    input: { upiId: "shop@okaxis", payeeName: "Shop", dailyCap: "50000" },
  },
  setUpiActiveAction: {
    min: "ADMIN",
    recent: true,
    input: { id: "x", active: false },
  },
  removeUpiAccountAction: {
    min: "ADMIN",
    recent: true,
    input: { id: "x" },
  },
  restoreUpiAccountAction: {
    min: "ADMIN",
    recent: true,
    input: { id: "x" },
  },
  setUpiCapAction: {
    min: "ADMIN",
    recent: true,
    input: { id: "x", dailyCap: "100" },
  },
  renameUpiAccountAction: {
    min: "ADMIN",
    recent: true,
    input: { id: "x", payeeName: "Vashu Sharma" },
  },
  setRateAction: {
    min: "ADMIN",
    recent: true,
    input: { buyRate: "1.0000", sellRate: "0.9500" },
  },
  setPauseAction: {
    min: "ADMIN",
    recent: true,
    input: { side: "buy", paused: true },
  },
  suspendUserAction: {
    min: "ADMIN",
    recent: true,
    input: { userId: "x", reason: "Fraud report" },
  },
  unsuspendUserAction: { min: "ADMIN", recent: true, input: { userId: "x" } },
  setUserRoleAction: {
    min: "ADMIN",
    recent: true,
    input: { userId: "x", role: "SUPPORT" },
  },
  approveDepositAction: {
    min: "FINANCE",
    recent: true,
    input: { depositId: "x" },
  },
  rejectDepositAction: {
    min: "FINANCE",
    recent: false,
    input: { depositId: "x", reason: "Not on statement" },
  },
  claimWithdrawalAction: {
    min: "FINANCE",
    recent: false,
    input: { withdrawalId: "x" },
  },
  approveWithdrawalAction: {
    min: "FINANCE",
    recent: true,
    input: { withdrawalId: "x" },
  },
  markPaidAction: {
    min: "FINANCE",
    recent: true,
    input: { withdrawalId: "x", payoutRef: "UTR123456" },
  },
  rejectWithdrawalAction: {
    min: "FINANCE",
    recent: false,
    input: { withdrawalId: "x", reason: "Wrong account" },
  },
  releaseWithdrawalAction: {
    min: "FINANCE",
    recent: false,
    input: { withdrawalId: "x" },
  },
};

const USER_ACTIONS: Record<string, unknown> = {
  createDepositAction: { unit: "RP", amount: "100" },
  submitUtrAction: { depositId: "x", utr: "123456789012" },
  cancelDepositAction: { depositId: "x" },
  createWithdrawalAction: { rp: "100", payoutMethodId: "x" },
  cancelWithdrawalAction: { withdrawalId: "x" },
  addPayoutMethodAction: { type: "UPI", upiId: "me@okaxis" },
  removePayoutMethodAction: { id: "x" },
  markAllReadAction: {},
};

const MINUTE = 60_000;

/** Makes the next getSession calls return this person (or nobody). */
function signIn(role: Role | null, sessionAgeMs = 0) {
  const now = new Date();
  const session = role && {
    user: {
      id: "u1",
      name: "Asha Rao",
      email: "asha@int.test",
      emailVerified: true,
      phoneNumberVerified: true,
      banned: false,
      role,
    },
    session: { createdAt: new Date(now.getTime() - sessionAgeMs) },
  };
  // The fake carries only what the guards read.
  vi.spyOn(auth.api, "getSession").mockResolvedValue(
    session as Awaited<ReturnType<typeof auth.api.getSession>>,
  );
}

const oneBelow = (min: Role) => ROLES[ROLES.indexOf(min) - 1] as Role;

describe("every server action is in this test", () => {
  it("has a row for each exported action", () => {
    const listed = [
      ...Object.keys(ADMIN_ACTIONS),
      ...Object.keys(USER_ACTIONS),
    ];
    expect(Object.keys(ACTIONS).sort()).toEqual(listed.sort());
  });
});

describe.each(Object.entries(ADMIN_ACTIONS))(
  "%s",
  (name, { min, recent, input }) => {
    const action = ACTIONS[name] as Action;

    it(`refuses ${oneBelow(min)} (one below ${min})`, async () => {
      signIn(oneBelow(min));
      await expect(action(input)).resolves.toMatchObject({
        ok: false,
        code: "FORBIDDEN",
      });
    });

    it("refuses a plain USER", async () => {
      signIn("USER");
      await expect(action(input)).resolves.toMatchObject({
        ok: false,
        code: "FORBIDDEN",
      });
    });

    if (recent) {
      it(`asks a ${min} with a 31-minute-old sign-in to sign in again`, async () => {
        signIn(min, 31 * MINUTE);
        await expect(action(input)).resolves.toMatchObject({
          ok: false,
          code: "REAUTH_REQUIRED",
        });
      });
    }
  },
);

describe.each([
  ...Object.entries(USER_ACTIONS),
  ...Object.entries(ADMIN_ACTIONS).map(([n, r]) => [n, r.input] as const),
])("%s", (name, input) => {
  it("sends a signed-out visitor to sign in", async () => {
    signIn(null);
    await expect((ACTIONS[name] as Action)(input)).rejects.toMatchObject({
      digest: expect.stringContaining("/sign-in"),
    });
  });
});
