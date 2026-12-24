import { expect, test } from "@playwright/test";
import {
  enterCode,
  readOtp,
  requestEmailCode,
  setRole,
  signInAgain,
  signUp,
} from "./helpers";

// Only touches the two users it creates, so it runs alongside the other files.
// The target asks for 3 email codes (sign-up, suspended attempt, final sign-in): the most
// allowed per 15 minutes.
test.setTimeout(150_000);

test("admin suspends a user (signed out, can't sign in), unsuspends and makes them Finance", async ({
  browser,
  page,
}) => {
  const email = await signUp(page, "Sam Target");
  // A normal user can't open the admin panel: /admin sends them to their dashboard.
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/dashboard$/);

  const adminCtx = await browser.newContext();
  const admin = await adminCtx.newPage();
  const adminEmail = await signUp(admin, "Users Admin");
  await setRole(adminEmail, "ADMIN");
  await signInAgain(admin, adminEmail);

  // ── Find the user ──
  await admin.goto("/admin/users");
  await admin.getByLabel("Search users").fill(email);
  await admin.getByRole("button", { name: "Search" }).click();
  await admin.getByRole("link", { name: /Sam Target/ }).click();
  await expect(
    admin.getByRole("heading", { name: "Sam Target", level: 1 }),
  ).toBeVisible();

  // ── Suspend: the user is signed out and can't sign back in ──
  await admin.getByRole("button", { name: "Suspend", exact: true }).click();
  const suspendDialog = admin.getByRole("dialog");
  await suspendDialog
    .getByLabel("Reason (staff only)")
    .fill("E2E test suspension");
  await suspendDialog
    .getByRole("button", { name: "Suspend", exact: true })
    .click();
  await expect(admin.getByText("Suspended", { exact: true })).toBeVisible({
    timeout: 15_000,
  });
  await expect(admin.getByText("E2E test suspension")).toBeVisible();

  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/sign-in$/);
  await requestEmailCode(page, email);
  await enterCode(page, await readOtp(email));
  await expect(
    page.getByText("This account is suspended. Contact support."),
  ).toBeVisible();

  // ── Unsuspend, then make them Finance ──
  await admin.getByRole("button", { name: "Unsuspend", exact: true }).click();
  await expect(
    admin.getByRole("button", { name: "Suspend", exact: true }),
  ).toBeVisible({
    timeout: 15_000,
  });
  await admin.getByLabel("New role").selectOption("FINANCE");
  await admin.getByRole("button", { name: "Change role" }).click();
  await admin
    .getByRole("dialog")
    .getByRole("button", { name: "Change role" })
    .click();
  await expect(
    admin.getByRole("heading", { name: "Sam Target", level: 1 }).locator(".."),
  ).toContainText("Finance", { timeout: 15_000 });

  // ── The user signs in again and has the new role ──
  await page.goto("/sign-in");
  await requestEmailCode(page, email);
  await enterCode(page, await readOtp(email));
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.goto("/admin/withdrawals");
  await expect(page).toHaveURL(/\/admin\/withdrawals/);

  // ── As Finance they can view users but change nobody ──
  await page.goto("/admin/users");
  await page.getByLabel("Search users").fill(adminEmail);
  await page.getByRole("button", { name: "Search" }).click();
  await page.getByRole("link", { name: /Users Admin/ }).click();
  await expect(
    page.getByText("You can view this user. Changes need a higher role."),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: /Suspend|Change role/ }),
  ).toHaveCount(0);

  await adminCtx.close();
});
