import { UnavailableError } from "@/core/errors";
import { describe, expect, it } from "vitest";
import { Msg91Sender } from "./msg91-sender";

type Call = { url: URL; init: RequestInit };

function fakeFetch(status: number, body: unknown) {
  const calls: Call[] = [];
  const fn = (async (url: URL, init: RequestInit) => {
    calls.push({ url, init });
    return new Response(JSON.stringify(body), { status });
  }) as typeof fetch;
  return { fn, calls };
}

const config = { authKey: "test-auth-key", templateId: "tpl_123" };

describe("Msg91Sender", () => {
  it("POSTs the OTP to MSG91 with the mobile in 91XXXXXXXXXX format", async () => {
    const { fn, calls } = fakeFetch(200, { type: "success" });
    await new Msg91Sender(config, fn).send("+919876543210", "123456");

    expect(calls).toHaveLength(1);
    const { url, init } = calls[0]!;
    expect(url.origin + url.pathname).toBe(
      "https://control.msg91.com/api/v5/otp",
    );
    expect(url.searchParams.get("mobile")).toBe("919876543210");
    expect(url.searchParams.get("otp")).toBe("123456");
    expect(url.searchParams.get("template_id")).toBe("tpl_123");
    expect(init.method).toBe("POST");
    expect(init.headers).toMatchObject({ authkey: "test-auth-key" });
  });

  it("throws when MSG91 answers with type=error", async () => {
    const { fn } = fakeFetch(200, {
      type: "error",
      message: "Invalid template",
    });
    await expect(
      new Msg91Sender(config, fn).send("+919876543210", "123456"),
    ).rejects.toThrow(UnavailableError);
  });

  it("throws on a non-2xx HTTP status", async () => {
    const { fn } = fakeFetch(500, {});
    await expect(
      new Msg91Sender(config, fn).send("+919876543210", "123456"),
    ).rejects.toThrow("SMS OTP delivery failed");
  });

  it("refuses non-Indian numbers without calling MSG91", async () => {
    const { fn, calls } = fakeFetch(200, { type: "success" });
    await expect(
      new Msg91Sender(config, fn).send("+14155550123", "123456"),
    ).rejects.toThrow(/\+91/);
    expect(calls).toHaveLength(0);
  });
});
