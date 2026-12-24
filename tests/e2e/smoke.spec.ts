import { expect, test } from "@playwright/test";

// The signed-in dashboard and its navigation are covered in auth.spec.ts.
test("opening the site signed out shows sign in / create account", async ({
  page,
}) => {
  await page.goto("/");

  await expect(page).toHaveURL(/\/sign-in$/);
  await expect(
    page.getByRole("heading", { name: "Welcome back" }),
  ).toBeVisible();
  await expect(page.getByRole("tab", { name: "Create account" })).toBeVisible();
});
