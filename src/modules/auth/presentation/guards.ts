import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { ForbiddenError, ReauthRequiredError } from "@/core/errors";
import { accountState } from "../domain/account";
import { hasRole, isRole, type Role } from "@/core/roles";
import type { Auth } from "../infrastructure/better-auth";

export type SessionUser = Auth["$Infer"]["Session"]["user"];

export const REAUTH_AFTER_MS = 30 * 60_000; // admin spec, decision 1

// next/headers already fails the build if a client component imports this,
// so no "server-only" (it would also break the Better Auth CLI, which loads index.ts).
export function makeGuards(auth: Auth) {
  // One session lookup per request, even when the layout and the page both ask.
  const getCurrentSession = cache(async () =>
    auth.api.getSession({ headers: await headers() }),
  );
  const getCurrentUser = cache(
    async (): Promise<SessionUser | null> =>
      (await getCurrentSession())?.user ?? null,
  );

  async function requireUser(): Promise<SessionUser> {
    const user = await getCurrentUser();
    if (!user) redirect("/sign-in");
    const state = accountState(user);
    if (state === "banned") redirect("/sign-in?error=banned");
    if (state === "onboarding") redirect("/onboarding");
    return user;
  }

  async function requireRole(min: Role): Promise<SessionUser> {
    const user = await requireUser();
    const role = user.role ?? "USER";
    if (!isRole(role) || !hasRole(role, min)) throw new ForbiddenError();
    return user;
  }

  /** requireRole, plus the session must be younger than 30 minutes (spec P9). */
  async function requireRecentRole(
    min: Role,
    now = Date.now(),
  ): Promise<SessionUser> {
    const user = await requireRole(min); // a too-low role is still FORBIDDEN first
    const session = await getCurrentSession();
    // From Redis, createdAt can arrive as a string; Better Auth itself reads it this way.
    const createdAt = session
      ? new Date(session.session.createdAt).getTime()
      : 0;
    if (now - createdAt > REAUTH_AFTER_MS) throw new ReauthRequiredError();
    return user;
  }

  return { getCurrentUser, requireUser, requireRole, requireRecentRole };
}
