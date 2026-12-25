import { expect, test, type Page } from "@playwright/test";
import { setRole, signInAgain, signUp, uniqueUtr } from "./helpers";

// Buy-flow users stay in the dev database: their ledger rows are append-only, so they can't be
// deleted (by design). They use @example.com addresses like every E2E user.
test.setTimeout(150_000);

async function buy(page: Page, rp: string) {
  await page.goto("/buy");
  await page.getByLabel("Amount", { exact: true }).fill(rp);
  await page.getByRole("button", { name: "Continue to pay" }).click();
  await expect(page).toHaveURL(/\/buy\/[a-z0-9]+$/, { timeout: 15_000 }); // first dev compile is slow
}

async function submitUtr(page: Page, utr: string) {
  await page.getByLabel("UTR number").fill(utr);
  await page.getByRole("button", { name: "I've paid, submit UTR" }).click();
}

test("buy → submit UTR → admin approves → balance updates; stale approve and duplicate UTR are refused", async ({
  browser,
  page,
}) => {
  const utr = uniqueUtr();

  // ── User: order 500 RP and submit the UTR ──
  await signUp(page, "Asha Buyer");
  await page.goto("/buy");
  await page.getByLabel("Amount", { exact: true }).fill("500");
  await expect(page.getByText("₹500.00", { exact: true })).toBeVisible(); // live quote
  await page.getByRole("button", { name: "Continue to pay" }).click();
  await expect(page).toHaveURL(/\/buy\/[a-z0-9]+$/, { timeout: 15_000 }); // first dev compile is slow
  const orderUrl = page.url();

  await expect(page.getByText("Pay exactly")).toBeVisible();
  await expect(page.getByRole("img", { name: /UPI QR code/ })).toBeVisible();
  await expect(page.getByText("rpay.simulated@nopsp").first()).toBeVisible();
  // Phones get "Pay with" app buttons, each opening the same prefilled payment.
  const payWith = page.getByRole("navigation", { name: "Pay with" });
  if (test.info().project.name === "mobile") {
    await expect(
      payWith.getByRole("link", { name: "PhonePe" }),
    ).toHaveAttribute(
      "href",
      /^phonepe:\/\/pay\?pa=rpay\.simulated@nopsp&.*&am=500\.00&/,
    );
    await expect(payWith.getByRole("link")).toHaveCount(4);
  } else {
    await expect(payWith).toBeHidden();
  }
  await submitUtr(
    page,
    `${utr.slice(0, 4)} ${utr.slice(4, 8)} ${utr.slice(8)}`,
  ); // spaces are fine
  await expect(page.getByText("Under review")).toBeVisible();

  // A normal user can't reach the admin panel.
  await page.goto("/admin/deposits");
  await expect(page).toHaveURL(/\/dashboard$/);

  // ── Admin: two tabs on the same queue ──
  const adminCtx = await browser.newContext();
  const admin = await adminCtx.newPage();
  const adminEmail = await signUp(admin, "Finance Admin");
  await setRole(adminEmail, "FINANCE");
  await signInAgain(admin, adminEmail);
  const staleTab = await adminCtx.newPage();

  for (const tab of [admin, staleTab]) await tab.goto("/admin/deposits");
  const row = (tab: Page) => tab.getByRole("listitem").filter({ hasText: utr });

  await row(admin).getByRole("button", { name: "Approve" }).click();
  await expect(admin.getByRole("dialog")).toContainText("₹500.00");
  await admin
    .getByRole("button", { name: "Yes, it's on the statement" })
    .click();
  await expect(row(admin)).toHaveCount(0); // left the "To review" tab

  // The second tab still shows the row; approving it again must change nothing.
  await row(staleTab).getByRole("button", { name: "Approve" }).click();
  await staleTab
    .getByRole("button", { name: "Yes, it's on the statement" })
    .click();
  // Next also renders an (empty) route-announcer alert, so match ours by its text.
  await expect(
    staleTab
      .getByRole("alert")
      .filter({ hasText: "This order was already reviewed" })
      .first(),
  ).toBeVisible();

  // ── User: balance shows the 500 RP exactly once ──
  await page.goto("/dashboard");
  await expect(page.getByText("500 RP", { exact: true }).first()).toBeVisible();
  await page.goto(orderUrl);
  await expect(page.getByText("Approved", { exact: true })).toBeVisible();

  // ── User: the bell shows the approval; opening Notifications clears it ──
  const bell = page
    .getByRole("link", { name: /^Notifications/ })
    .filter({ visible: true });
  await expect(bell).toHaveAccessibleName("Notifications, 1 unread");
  await bell.click();
  await expect(page).toHaveURL(/\/notifications$/);
  const note = page.getByRole("listitem").filter({ hasText: "RP added" });
  await expect(note).toContainText("(new)");
  await expect(bell).toHaveAccessibleName("Notifications"); // marked read
  await expect(note).toContainText("(new)"); // dot stays until they leave
  await note.getByRole("link").click();
  await expect(page).toHaveURL(orderUrl);

  // ── The same UTR can't be used again ──
  await buy(page, "100");
  await submitUtr(page, utr);
  await expect(
    page
      .getByRole("alert")
      .filter({ hasText: "This UTR has already been used" }),
  ).toBeVisible();

  await adminCtx.close();
});
