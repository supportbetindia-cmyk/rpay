import { expect, test } from "@playwright/test";
import {
  ageSessions,
  enterCode,
  readOtp,
  requestEmailCode,
  setRole,
  signInAgain,
  signUp,
} from "./helpers";

// Admin spec P9: sensitive admin actions need a sign-in from the last 30 minutes.
// Leaves one switched-off e2e UPI ID behind (IDs are never deleted), like upi-admin.spec.ts.
test.setTimeout(120_000);

test("an old session must sign in again before a sensitive action, then lands back on the page", async ({
  page,
}) => {
  const upiId = `e2ere${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}@okaxis`;
  const email = await signUp(page, "Reauth Admin");
  await setRole(email, "ADMIN");
  await signInAgain(page, email);
  await ageSessions(email, 40);

  await page.goto("/admin/upi");
  // The form opens from the "Add UPI ID" button (a native <details>).
  await page.locator("summary", { hasText: "Add UPI ID" }).click();
  await page.getByLabel("UPI ID", { exact: true }).fill(upiId);
  await page.getByLabel("Payee name").fill("E2E Reauth");
  await page.getByLabel("Daily limit (₹)").fill("100");
  await page.getByRole("button", { name: "Add UPI ID" }).click();

  await expect(
    page.getByText("For safety, sign in again to do this."),
  ).toBeVisible();
  await expect(
    page.getByRole("listitem").filter({ hasText: upiId }),
  ).toHaveCount(0);

  await page.getByRole("button", { name: "Sign in again" }).click();
  await expect(page).toHaveURL(/\/sign-in\?reauth=1&next=%2Fadmin%2Fupi$/);
  await expect(
    page.getByRole("heading", { name: "Confirm it's you" }),
  ).toBeVisible();
  await requestEmailCode(page, email);
  await enterCode(page, await readOtp(email));
  await expect(page).toHaveURL(/\/admin\/upi$/);

  // Fresh session: the same action now works (the form is still open). Switch the ID off
  // so no buy lands on it.
  await page.getByLabel("UPI ID", { exact: true }).fill(upiId);
  await page.getByLabel("Payee name").fill("E2E Reauth");
  await page.getByLabel("Daily limit (₹)").fill("100");
  await page.getByRole("button", { name: "Add UPI ID" }).click();
  const card = page.getByRole("listitem").filter({ hasText: upiId });
  await expect(card).toBeVisible({ timeout: 15_000 }); // list refresh is slow under parallel load
  await card.getByRole("button", { name: "Switch off" }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /switch off/i })
    .click();
  await expect(card.getByText("Off", { exact: true })).toBeVisible();
});
