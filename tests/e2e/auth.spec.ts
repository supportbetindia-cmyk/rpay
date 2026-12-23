import { expect, test } from "@playwright/test";
import {
  chooseMobile,
  deleteUser,
  enterCode,
  readOtp,
  signOut,
  uniqueEmail,
  uniqueMobile,
  userExists,
} from "./helpers";

test("signed-out visitors are sent to sign-in", async ({ page }) => {
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/sign-in$/);
});

test("new user signs up by email, onboards, signs out, then signs in by mobile", async ({
  page,
}) => {
  const email = uniqueEmail();
  const mobile = uniqueMobile();
  try {
    await page.goto("/sign-in");
    await page.getByLabel("Email").fill(email);
    await page.getByRole("button", { name: "Continue" }).click();
    await enterCode(page, await readOtp(email));
    await expect(page).toHaveURL(/\/onboarding$/);

    // Not onboarded yet, so app pages keep sending them back (R1).
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/onboarding$/);

    await page.getByLabel("Full name").fill("Asha Rao");
    await page.getByLabel("Mobile number").fill(mobile);
    await page.getByRole("button", { name: "Send code" }).click();
    await enterCode(page, await readOtp(`+91${mobile}`));
    await expect(page).toHaveURL(/\/dashboard$/);

    // Exactly one nav is visible: bottom tabs on mobile, rail on desktop.
    await expect(page.getByRole("heading", { name: "Home" })).toBeVisible();
    const nav = page
      .getByRole("navigation", { name: "Main" })
      .filter({ visible: true });
    await expect(nav).toHaveCount(1);
    await expect(nav.getByRole("link", { name: "Home" })).toHaveAttribute(
      "aria-current",
      "page",
    );

    await signOut(page);

    await chooseMobile(page);
    await page.getByLabel("Mobile number").fill(mobile);
    await page.getByRole("button", { name: "Continue" }).click();
    await enterCode(page, await readOtp(`+91${mobile}`));
    await expect(page).toHaveURL(/\/dashboard$/);
  } finally {
    await deleteUser(email);
  }
});

test("a 4th code within 15 minutes is refused", async ({ page }) => {
  const email = uniqueEmail();
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Continue" }).click();
  await readOtp(email);

  const resend = page.getByRole("button", { name: "Resend code" });
  for (let sent = 2; sent <= 3; sent++) {
    await resend.click();
    await readOtp(email);
  }

  await resend.click();
  await expect(page.getByText(/Too many attempts/)).toBeVisible();
});

test("mobile sign-in with an unregistered number creates no account and reveals nothing", async ({
  page,
}) => {
  const mobile = uniqueMobile();
  await page.goto("/sign-in");
  await chooseMobile(page);
  await page.getByLabel("Mobile number").fill(mobile);
  await page.getByRole("button", { name: "Continue" }).click();
  await enterCode(page, await readOtp(`+91${mobile}`));

  // Same text as a wrong code (R7).
  await expect(
    page.getByText("That code didn't work. Check it, or request a new one."),
  ).toBeVisible();
  expect(await userExists({ phoneNumber: `+91${mobile}` })).toBe(false);
});
