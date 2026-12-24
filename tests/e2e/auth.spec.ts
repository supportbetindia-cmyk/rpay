import { expect, test } from "@playwright/test";
import {
  chooseMobile,
  deleteUser,
  enterCode,
  phoneOf,
  readOtp,
  signOut,
  signUp,
  uniqueEmail,
  uniqueMobile,
  userExists,
} from "./helpers";

test("signed-out visitors are sent to sign-in", async ({ page }) => {
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/sign-in$/);
});

test("new user creates an account, onboards, signs out, then signs in by mobile", async ({
  page,
}) => {
  const email = uniqueEmail();
  const mobile = uniqueMobile();
  try {
    await page.goto("/sign-in");
    await page.getByRole("tab", { name: "Create account" }).click();
    await expect(page.getByText("Step 1 of 3 · Your email")).toBeVisible();
    await page.getByLabel("Email").fill(email);
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(
      page.getByText("Step 2 of 3 · Check your email"),
    ).toBeVisible();
    await enterCode(page, await readOtp(email));
    await expect(page).toHaveURL(/\/onboarding$/);
    await expect(
      page.getByText("Step 3 of 3 · Your name and mobile"),
    ).toBeVisible();

    // Not onboarded yet, so app pages keep sending them back (R1).
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/onboarding$/);

    await page.getByLabel("Full name").fill("Asha Rao");
    await page.getByLabel("Mobile number").fill(mobile);
    await page.getByRole("button", { name: "Send code" }).click();
    await enterCode(page, await readOtp(`+91${mobile}`));
    await expect(page).toHaveURL(/\/dashboard$/);

    // Opening the site signed in goes to Home.
    await page.goto("/");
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

// Spec C2: once onboarded, the mobile can't be swapped through Better Auth's own endpoint
// with only a code to the new number. The calls run inside the page so the browser sends its Origin.
test("an onboarded user can't change their mobile through the auth API", async ({
  page,
}) => {
  const email = await signUp(page, "Gap Check");
  try {
    const before = await phoneOf(email);
    const newPhone = `+91${uniqueMobile()}`;
    const post = (path: string, body: object) =>
      page.evaluate(
        async ([path, body]) => {
          const res = await fetch(`/api/auth${path}`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(body),
          });
          return { status: res.status, text: await res.text() };
        },
        [path, body] as const,
      );

    expect(
      (await post("/phone-number/send-otp", { phoneNumber: newPhone })).status,
    ).toBe(200);
    const res = await post("/phone-number/verify", {
      phoneNumber: newPhone,
      code: await readOtp(newPhone),
      updatePhoneNumber: true,
    });

    expect(res.status).toBe(403);
    expect(res.text).toContain("use Change mobile on your profile");
    expect(await phoneOf(email)).toBe(before);
  } finally {
    await deleteUser(email);
  }
});
