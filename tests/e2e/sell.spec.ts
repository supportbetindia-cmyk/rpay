import { expect, test, type Page } from "@playwright/test";
import { endCooling, setRole, signInAgain, signUp, uniqueUtr } from "./helpers";

// Sell flow end to end. Like the buy spec, these users stay in the dev database (append-only
// ledger rows). Seeded rate: sell ₹0.95 per RP.
test.setTimeout(240_000);

async function buyAndApprove(user: Page, admin: Page, rp: string) {
  const utr = uniqueUtr();
  await user.goto("/buy");
  await user.getByLabel("Amount", { exact: true }).fill(rp);
  await user.getByRole("button", { name: "Continue to pay" }).click();
  await expect(user).toHaveURL(/\/buy\/[a-z0-9]+$/, { timeout: 15_000 });
  await user.getByLabel("UTR number").fill(utr);
  await user.getByRole("button", { name: "I've paid, submit UTR" }).click();
  await expect(user.getByText("Under review")).toBeVisible();

  await admin.goto("/admin/deposits");
  const row = admin.getByRole("listitem").filter({ hasText: utr });
  await row.getByRole("button", { name: "Approve" }).click();
  await admin
    .getByRole("button", { name: "Yes, it's on the statement" })
    .click();
  await expect(row).toHaveCount(0);
}

async function startSell(page: Page, rp: string) {
  await page.goto("/sell");
  await page.getByLabel("Amount to sell").fill(rp);
  await page.getByRole("button", { name: "Review sell" }).click();
  await expect(
    page.getByRole("heading", { name: "Check and confirm" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Confirm sell" }).click();
  await expect(page).toHaveURL(/\/sell\/[a-z0-9]+$/, { timeout: 15_000 });
}

test("add UPI → sell → cancel; sell again → admin picks up, pays by QR → seller sees Paid", async ({
  browser,
  page,
}) => {
  // ── Setup: a seller with 500 RP, and a Finance admin ──
  const sellerEmail = await signUp(page, "Sam Seller");
  const adminCtx = await browser.newContext();
  const admin = await adminCtx.newPage();
  const adminEmail = await signUp(admin, "Payout Admin");
  await setRole(adminEmail, "FINANCE");
  await signInAgain(admin, adminEmail);
  await buyAndApprove(page, admin, "500");

  // ── Seller: no account yet, so selling points to adding one ──
  await page.goto("/sell");
  await expect(page.getByText("Add a bank account or UPI ID")).toBeVisible();
  await page.getByRole("link", { name: "+ Add an account" }).click();
  await expect(page).toHaveURL(/\/payout-methods$/);
  await page.getByRole("radio", { name: "UPI" }).click();
  const upiId = `sam.${Date.now()}@okaxis`;
  await page.getByLabel("UPI ID").fill(upiId);
  await page.getByRole("button", { name: "Add account" }).click();
  await expect(page.getByText("Account added")).toBeVisible();

  // A new account can't be used for 24 hours.
  await page.goto("/sell");
  await expect(
    page.getByRole("radio", { name: new RegExp(upiId) }),
  ).toBeDisabled();
  await endCooling(sellerEmail);

  // ── Seller: sell 100 RP, then cancel → RP comes back ──
  await page.goto("/sell");
  await page.getByLabel("Amount to sell").fill("100");
  await expect(page.getByText("₹95.00", { exact: true })).toBeVisible(); // live quote
  await page.getByRole("button", { name: "Review sell" }).click();
  await page.getByRole("button", { name: "Confirm sell" }).click();
  await expect(page).toHaveURL(/\/sell\/[a-z0-9]+$/, { timeout: 15_000 });
  await expect(page.getByText("Waiting", { exact: true })).toBeVisible();
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Cancel sell" }).click();
  await expect(page.getByText("Cancelled", { exact: true })).toBeVisible();

  // ── Seller: sell 300 RP for real ──
  await startSell(page, "300");
  const sellUrl = page.url();
  const reference = (await page.getByText(/^Sell WD/).textContent())!.replace(
    "Sell ",
    "",
  );
  await page.goto("/dashboard");
  await expect(page.getByText("held for a sell")).toBeVisible();
  await expect(page.getByText("200 RP", { exact: true }).first()).toBeVisible();

  // ── Admin: pick it up; the QR appears only now; mark paid ──
  await admin.goto("/admin/withdrawals");
  const row = admin.getByRole("listitem").filter({ hasText: reference });
  await expect(row).toContainText("₹285.00");
  await expect(row.getByRole("img", { name: /UPI QR code/ })).toHaveCount(0);
  await row.getByRole("button", { name: "Pick up to pay" }).click();
  await expect(row).toHaveCount(0); // moved to the Processing tab

  // The seller can no longer cancel.
  await page.goto(sellUrl);
  await expect(page.getByText("Processing", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Cancel sell" })).toHaveCount(
    0,
  );

  // ── Hand back (admin spec P10): it's waiting again, then picked up once more ──
  await admin.goto("/admin/withdrawals?status=PROCESSING");
  await row.getByRole("button", { name: "Hand back" }).click();
  await admin
    .getByRole("dialog")
    .getByRole("button", { name: "Yes, hand it back" })
    .click();
  await expect(row).toHaveCount(0, { timeout: 15_000 });
  await admin.goto("/admin/withdrawals");
  await row.getByRole("button", { name: "Pick up to pay" }).click();
  await expect(row).toHaveCount(0);

  await admin.goto("/admin/withdrawals?status=PROCESSING");
  await expect(row.getByRole("img", { name: /UPI QR code/ })).toBeVisible();
  await row.getByRole("button", { name: "Mark paid" }).click();
  const payoutRef = uniqueUtr();
  await admin.getByLabel(/Payout reference/).fill(payoutRef);
  await admin.getByRole("button", { name: "Yes, money sent" }).click();
  await expect(row).toHaveCount(0);

  // ── Seller: Paid, with the reference; History lists both sells ──
  await page.goto(sellUrl);
  await expect(page.getByText("Paid", { exact: true }).first()).toBeVisible();
  await expect(page.getByText(payoutRef)).toBeVisible();
  await page.goto("/history?type=sell");
  await expect(page.getByText(/^Sold/)).toHaveCount(2);
  await page.goto("/dashboard");
  await expect(page.getByText("held for a sell")).toHaveCount(0);

  await adminCtx.close();
});

test("profile shows the user's details and links; staff get the admin link", async ({
  page,
}) => {
  const email = await signUp(page, "Priya Profile");
  await page.goto("/profile");
  await expect(
    page.getByRole("heading", { name: "Priya Profile" }),
  ).toBeVisible();
  await expect(page.getByText(email)).toBeVisible();
  await expect(page.getByRole("link", { name: /Admin panel/ })).toHaveCount(0);
  await page.getByRole("link", { name: /Payout accounts/ }).click();
  await expect(page).toHaveURL(/\/payout-methods$/);

  await setRole(email, "SUPPORT");
  await signInAgain(page, email);
  await page.goto("/profile");
  await page.getByRole("link", { name: /Admin panel/ }).click();
  await expect(page).toHaveURL(/\/admin$/);

  // Admin home: numbers, and the waiting cards open the queues.
  await expect(
    page.getByRole("heading", { name: "Admin home", level: 1 }),
  ).toBeVisible();
  await expect(page.getByRole("row", { name: /In \(buys\)/ })).toBeVisible();
  await page.getByRole("link", { name: /Buys to check/ }).click();
  await expect(page).toHaveURL(/\/admin\/deposits\?status=UNDER_REVIEW$/);
});
