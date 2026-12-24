import { expect, test } from "@playwright/test";
// helpers first: it loads dotenv before src/lib/db reads the environment.
import { setRole, signInAgain, signUp } from "./helpers";
import { db } from "../../src/lib/db";
import { settingsAdmin } from "../../src/modules/config/composition";

// Changes what every other test depends on (the rate, buying on/off), so it runs in its own
// Playwright project after the mobile and desktop ones (playwright.config.ts). afterAll puts
// the rates back and unpauses through the real use cases, so the dev database is left as found
// (plus history and audit rows) even if a step fails.
test.setTimeout(150_000);

let adminId: string | null = null;
let original: { buy: string; sell: string } | null = null;

test.afterAll(async () => {
  if (!adminId) return;
  const who = { actorId: adminId, ip: null, userAgent: "e2e cleanup" };
  if (original) await settingsAdmin.setRate({ ...who, ...original }); // no-op if unchanged
  await settingsAdmin.setPause({ ...who, side: "buy", paused: false });
});

test("admin changes the buy rate and pauses buying, both show in the audit log; finance sees settings read-only", async ({
  browser,
  page,
}) => {
  const email = await signUp(page, "Settings Admin");
  await setRole(email, "ADMIN");
  adminId = (await db.user.findUniqueOrThrow({ where: { email } })).id;
  await signInAgain(page, email);

  // ── Rates: change, check the Buy page, see it in the history ──
  await page.goto("/admin/settings");
  const buyField = page.getByLabel("Buy rate (₹ per RP)");
  const sellField = page.getByLabel("Sell rate (₹ per RP)");
  original = {
    buy: await buyField.inputValue(),
    sell: await sellField.inputValue(),
  };
  const target = original.buy === "1.0100" ? "1.0200" : "1.0100";

  await buyField.fill(target);
  await page.getByRole("button", { name: "Review change" }).click();
  await expect(page.getByText(`₹${original.buy} → ₹${target}`)).toBeVisible();
  await page.getByRole("button", { name: "Save rates" }).click();
  await expect(page.getByRole("listitem").first()).toContainText(
    `Buy ₹${target} · Sell ₹${original.sell}`,
    { timeout: 15_000 },
  );

  await page.goto("/buy");
  await expect(page.getByText(`₹${target} per RP`)).toBeVisible();

  // ── Audit log: the change is recorded with who did it and what changed ──
  // This project runs alone, so the newest rate row is ours.
  await page.goto("/admin/audit?entityType=rate");
  const newestRate = page.getByRole("main").getByRole("listitem").first();
  await expect(newestRate).toContainText("Changed the rates");
  await expect(newestRate).toContainText("by Settings Admin");
  await expect(newestRate).toContainText(
    `buy rate: ${original.buy} → ${target}`,
  );

  // ── Pause buying: the Buy page refuses; resume brings the form back ──
  await page.goto("/admin/settings");
  await page.getByRole("button", { name: "Pause buying" }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Pause buying" })
    .click();
  await expect(page.getByRole("button", { name: "Resume buying" })).toBeVisible(
    {
      timeout: 15_000,
    },
  );

  await page.goto("/buy");
  await expect(
    page.getByText("Buying is paused right now. Please try again later."),
  ).toBeVisible();

  await page.goto("/admin/settings");
  await page.getByRole("button", { name: "Resume buying" }).click();
  await expect(page.getByRole("button", { name: "Pause buying" })).toBeVisible({
    timeout: 15_000,
  });
  await page.goto("/buy");
  await expect(page.getByText(`₹${target} per RP`)).toBeVisible();

  await page.goto("/admin/audit?entityType=app_setting");
  const newestSwitch = page.getByRole("main").getByRole("listitem").first();
  await expect(newestSwitch).toContainText("Switched buying");
  await expect(newestSwitch).toContainText("paused: yes → no");

  // ── FINANCE: sees the page, can't change anything ──
  const financeCtx = await browser.newContext();
  const finance = await financeCtx.newPage();
  const financeEmail = await signUp(finance, "Settings Finance");
  await setRole(financeEmail, "FINANCE");
  await signInAgain(finance, financeEmail);
  await finance.goto("/admin/settings");
  await expect(
    finance.getByText(
      "You can view settings. Changing them needs the Admin role.",
    ),
  ).toBeVisible();
  await expect(
    finance.getByRole("button", { name: "Review change" }),
  ).toHaveCount(0);
  await expect(
    finance.getByRole("button", { name: /Pause|Resume/ }),
  ).toHaveCount(0);

  // Read-only audit log is open to every staff role.
  await finance.goto("/admin/audit?entityType=rate");
  await expect(
    finance.getByRole("main").getByRole("listitem").first(),
  ).toContainText("Changed the rates");
  await financeCtx.close();
});
