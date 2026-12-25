import "dotenv/config";
import { expect, type Page } from "@playwright/test";
import { db } from "../../src/lib/db";
import { redis } from "../../src/lib/redis";

// Unique per test and per project, so mobile and desktop runs never share an account or OTP quota.
export function uniqueEmail(): string {
  return `e2e-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;
}

// 10 digits starting with 9: a valid Indian mobile.
export function uniqueMobile(): string {
  return `9${String(Math.floor(Math.random() * 1e9)).padStart(9, "0")}`;
}

// ConsoleSender mirrors each code to dev:otp:<to>. GETDEL so the next call waits for a fresh code.
export async function readOtp(to: string): Promise<string> {
  const key = `dev:otp:${to.toLowerCase()}`;
  let code: string | null = null;
  await expect
    .poll(async () => (code = await redis.getdel(key)), { timeout: 10_000 })
    .not.toBeNull();
  return code!;
}

export async function enterCode(page: Page, code: string) {
  // The OTP field submits by itself on the 6th digit. Next keeps the previous page mounted but
  // hidden after a client navigation, so an earlier OTP field can still be in the DOM.
  await page.getByLabel("6-digit code").filter({ visible: true }).fill(code);
}

// After a full page load (e.g. sign-out) the button can render before React hydrates it,
// and a click in that gap does nothing. Retry until the mobile field actually appears.
export async function chooseMobile(page: Page) {
  await expect(async () => {
    await page.getByRole("button", { name: "Mobile" }).click();
    await expect(page.getByLabel("Mobile number")).toBeVisible({
      timeout: 1_000,
    });
  }).toPass({ timeout: 15_000 });
}

export async function userExists(where: {
  email?: string;
  phoneNumber?: string;
}) {
  return (await db.user.count({ where })) > 0;
}

export async function phoneOf(email: string) {
  return (await db.user.findUniqueOrThrow({ where: { email } })).phoneNumber;
}

export async function deleteUser(email: string) {
  await db.user.deleteMany({ where: { email } });
}

// Same hydration gap as chooseMobile: a Continue click that lands before React hydrates submits
// the form natively and reloads the sign-in page empty. Retry until the code field shows. The
// inner wait is long enough for a slow send (~2-3 s), so a click that worked isn't repeated.
// A send slower than that (a freshly started dev server) still lands on the code screen, so a
// retry only waits when the email field is already gone instead of trying to fill it again.
export async function requestEmailCode(page: Page, email: string) {
  const code = page.getByLabel("6-digit code").filter({ visible: true });
  const field = page.getByLabel("Email");
  await expect(async () => {
    if (await field.isVisible()) {
      await field.fill(email);
      await page.getByRole("button", { name: "Continue" }).click();
    }
    await expect(code).toBeVisible({ timeout: 8_000 });
  }).toPass({ timeout: 45_000 });
}

/** Signs up by email and finishes onboarding; ends on /dashboard. */
export async function signUp(page: Page, name: string): Promise<string> {
  const email = uniqueEmail();
  const mobile = uniqueMobile();
  await page.goto("/sign-in");
  await requestEmailCode(page, email);
  await enterCode(page, await readOtp(email));
  await expect(page).toHaveURL(/\/onboarding$/);
  await page.getByLabel("Full name").fill(name);
  await page.getByLabel("Mobile number").fill(mobile);
  await page.getByRole("button", { name: "Send code" }).click();
  await enterCode(page, await readOtp(`+91${mobile}`));
  await expect(page).toHaveURL(/\/dashboard$/);
  return email;
}

/** Signs in again by email (e.g. after a role change, which the cached session doesn't see). */
export async function signInAgain(page: Page, email: string) {
  await signOut(page);
  await requestEmailCode(page, email);
  await enterCode(page, await readOtp(email));
  await expect(page).toHaveURL(/\/dashboard$/);
}

/** Sign out lives on the Profile page. */
export async function signOut(page: Page) {
  await page.goto("/profile");
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/sign-in$/);
}

/** Skips a payout account's 24 h cooling period (decision 7). */
export async function endCooling(email: string) {
  await db.payoutMethod.updateMany({
    where: { user: { email } },
    data: { usableAfter: new Date(Date.now() - 1000) },
  });
}

export async function setRole(email: string, role: string) {
  await db.user.update({ where: { email }, data: { role } });
}

/** A random 12-digit UTR, unique per run. */
export function uniqueUtr(): string {
  return String(Math.floor(Math.random() * 9e11) + 1e11);
}

/** Makes the user's sessions look `minutes` old (admin spec P9 asks for a recent sign-in). */
export async function ageSessions(email: string, minutes: number) {
  const { id } = await db.user.findUniqueOrThrow({ where: { email } });
  const refs = JSON.parse(
    (await redis.get(`active-sessions-${id}`)) ?? "[]",
  ) as { token: string }[];
  const createdAt = new Date(Date.now() - minutes * 60_000).toISOString();
  for (const { token } of refs) {
    const raw = await redis.get(token);
    const ttl = await redis.ttl(token);
    if (!raw || ttl <= 0) continue;
    const stored = JSON.parse(raw) as { session: { createdAt: string } };
    stored.session.createdAt = createdAt;
    await redis.set(token, JSON.stringify(stored), "EX", ttl);
  }
}
