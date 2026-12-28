import { expect, test } from "@playwright/test";
import { setRole, signInAgain, signUp } from "./helpers";

// Runs against the dev database, in parallel with the buy test. The ID added here gets the
// smallest allowed limit (₹100) and changes only to ₹200, so the buy test's ₹500 order never
// fits under it and keeps landing on the seeded ID. It ends by removing its ID, so runs leave
// no clutter in the list.
test.setTimeout(120_000);

test("admin adds a UPI ID, previews its QR, changes the limit and switches it off; others can't", async ({
  browser,
  page,
}) => {
  const upiId = `e2e${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}@okaxis`;

  // ── A normal user can't open the page ──
  await signUp(page, "Uma User");
  await page.goto("/admin/upi");
  await expect(page).toHaveURL(/\/dashboard$/);

  // ── ADMIN: add ──
  const adminCtx = await browser.newContext();
  const admin = await adminCtx.newPage();
  const adminEmail = await signUp(admin, "Upi Admin");
  await setRole(adminEmail, "ADMIN");
  await signInAgain(admin, adminEmail);
  await admin.goto("/admin/upi");

  // The form opens from the "Add UPI ID" button (a native <details>).
  await admin.locator("summary", { hasText: "Add UPI ID" }).click();
  await admin.getByLabel("UPI ID", { exact: true }).fill(upiId.toUpperCase()); // stored lowercase
  await admin.getByLabel("Payee name").fill("E2E Shop");
  await admin.getByLabel("Daily limit (₹)").fill("100");
  await admin.getByRole("button", { name: "Add UPI ID" }).click();

  const card = admin.getByRole("listitem").filter({ hasText: upiId });
  await expect(card).toBeVisible();
  await expect(card.getByText("On", { exact: true })).toBeVisible();
  await expect(card).toContainText("of ₹100.00");

  // ── Preview QR ──
  await card.getByText("Show test QR").click();
  await expect(
    card.getByRole("img", { name: `Test QR code for ${upiId}` }),
  ).toBeVisible();

  // ── Change limit ──
  await card.getByRole("button", { name: "Change limit" }).click();
  await card.getByLabel("New daily limit (₹)").fill("200");
  await card.getByRole("button", { name: "Save" }).click();
  await expect(card).toContainText("of ₹200.00");

  // ── Switch off, through the confirmation ──
  await card.getByRole("button", { name: "Switch off" }).click();
  const dialog = admin.getByRole("dialog");
  await expect(dialog).toContainText(`Switch off ${upiId}?`);
  await dialog.getByRole("button", { name: "Switch off" }).click();
  await expect(card.getByText("Off", { exact: true })).toBeVisible();
  await expect(card.getByRole("button", { name: "Switch on" })).toBeVisible();
  await expect(
    admin
      .getByRole("region", { name: /^Off/ })
      .getByRole("listitem")
      .filter({ hasText: upiId }),
  ).toBeVisible();

  // ── FINANCE: sees the list, can't change it ──
  const financeCtx = await browser.newContext();
  const finance = await financeCtx.newPage();
  const financeEmail = await signUp(finance, "Fin Viewer");
  await setRole(financeEmail, "FINANCE");
  await signInAgain(finance, financeEmail);
  await finance.goto("/admin/upi");

  await expect(
    finance.getByRole("listitem").filter({ hasText: upiId }),
  ).toBeVisible();
  await expect(
    finance.getByText("Changing them needs the Admin role"),
  ).toBeVisible();
  await expect(finance.getByRole("button", { name: "Add UPI ID" })).toHaveCount(
    0,
  );
  await expect(
    finance.getByRole("button", { name: /Switch (on|off)|Change limit/ }),
  ).toHaveCount(0);

  await expect(finance.getByRole("button", { name: "Remove" })).toHaveCount(0);

  // ── ADMIN: remove it (only offered once it's off), through the confirmation ──
  await card.getByRole("button", { name: "Remove" }).click();
  const removeDialog = admin.getByRole("dialog");
  await expect(removeDialog).toContainText(`Remove ${upiId}?`);
  await removeDialog.getByRole("button", { name: "Remove" }).click();
  await expect(card).toHaveCount(0);

  // Adding it again is refused.
  await admin.reload();
  await admin.locator("summary", { hasText: "Add UPI ID" }).click();
  await admin.getByLabel("UPI ID", { exact: true }).fill(upiId);
  await admin.getByLabel("Payee name").fill("E2E Shop");
  await admin.getByLabel("Daily limit (₹)").fill("100");
  await admin.getByRole("button", { name: "Add UPI ID" }).click();
  await expect(
    admin.getByText(
      "This UPI ID was removed earlier. Restore it from the Removed list.",
    ),
  ).toBeVisible();

  await adminCtx.close();
  await financeCtx.close();
});
