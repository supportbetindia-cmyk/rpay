import "dotenv/config";
import { admin } from "better-auth/plugins";
import { describe, expect, it } from "vitest";
import { auth } from "@/modules/auth";

// Each endpoint with its own method: a GET-only endpoint answers 404 to a POST even when enabled.
const endpoints = Object.values(admin().endpoints).map((e) => ({
  path: e.path,
  method: String(e.options.method),
}));

describe("Better Auth admin endpoints are switched off (spec P1)", () => {
  it.each(endpoints)(
    "$method /api/auth$path → 404",
    async ({ path, method }) => {
      const res = await auth.handler(
        new Request(`${process.env.BETTER_AUTH_URL}/api/auth${path}`, {
          method,
          ...(method !== "GET" && {
            headers: { "content-type": "application/json" },
            body: "{}",
          }),
        }),
      );
      expect(res.status).toBe(404);
    },
  );
});
