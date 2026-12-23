import { defineConfig, devices } from "@playwright/test";

// E2E_BASE_URL points the tests at an already-running server on another port.
const baseURL = process.env.E2E_BASE_URL ?? "http://localhost:3000";

export default defineConfig({
  testDir: "tests/e2e",
  use: { baseURL },
  projects: [
    // settings.spec.ts changes the rate and the pause switches every other test depends on,
    // so it runs alone after the others. To run just it: --project=settings --no-deps
    {
      name: "mobile",
      use: { ...devices["Pixel 7"] },
      testIgnore: /settings\.spec/,
    },
    {
      name: "desktop",
      use: { ...devices["Desktop Chrome"] },
      testIgnore: /settings\.spec/,
    },
    {
      name: "settings",
      use: { ...devices["Desktop Chrome"] },
      testMatch: /settings\.spec/,
      dependencies: ["mobile", "desktop"],
    },
  ],
  webServer: {
    command: "pnpm dev",
    url: baseURL,
    reuseExistingServer: !process.env.CI,
  },
});
