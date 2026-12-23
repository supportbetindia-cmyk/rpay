import { expect, test } from "@playwright/test";

// The signed-in dashboard and its navigation are covered in auth.spec.ts.
test("landing page renders", async ({ page }) => {
  await page.goto("/");

  await expect(page.getByRole("heading", { name: "RPay" })).toBeVisible();
});
