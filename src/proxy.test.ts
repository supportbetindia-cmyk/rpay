import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { proxy } from "./proxy";

function request(path: string, cookie?: string) {
  return new NextRequest(`http://localhost:3000${path}`, {
    headers: cookie ? { cookie } : {},
  });
}

describe("proxy", () => {
  it("redirects a protected page to /sign-in without a session cookie", () => {
    const res = proxy(request("/dashboard"));
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("http://localhost:3000/sign-in");
  });

  it("lets a protected page through with a session cookie", () => {
    const res = proxy(request("/dashboard", "better-auth.session_token=abc"));
    expect(res.headers.get("location")).toBeNull();
  });

  it.each(["/", "/sign-in"])("lets public page %s through", (path) => {
    expect(proxy(request(path)).headers.get("location")).toBeNull();
  });

  it("protects /onboarding (it needs a session)", () => {
    expect(proxy(request("/onboarding")).status).toBe(307);
  });
});
