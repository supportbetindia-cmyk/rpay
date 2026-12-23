import { Resend } from "resend";
import { UnavailableError } from "@/core/errors";
import { describe, expect, it } from "vitest";
import { type EmailClient, ResendSender } from "./resend-sender";

type Payload = Parameters<EmailClient["emails"]["send"]>[0];

function fakeClient(error: { message: string } | null) {
  const sent: Payload[] = [];
  const client: EmailClient = {
    emails: {
      async send(payload) {
        sent.push(payload);
        return { error };
      },
    },
  };
  return { client, sent };
}

describe("ResendSender", () => {
  it("emails the code from the configured address", async () => {
    const { client, sent } = fakeClient(null);
    await new ResendSender(client, "RPay <no-reply@example.com>").send(
      "a@x.com",
      "654321",
    );

    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({
      from: "RPay <no-reply@example.com>",
      to: "a@x.com",
    });
    expect(sent[0]?.text).toContain("654321");
  });

  it("throws when Resend returns an error (it does not throw by itself)", async () => {
    const { client } = fakeClient({ message: "invalid_from_address" });
    await expect(
      new ResendSender(client, "bad").send("a@x.com", "654321"),
    ).rejects.toThrow(UnavailableError);
  });

  it("accepts the real Resend SDK client", () => {
    // Compile-time check that the real SDK fits EmailClient; no request is made.
    const real: EmailClient = new Resend("re_test_dummy");
    expect(real.emails).toBeDefined();
  });
});
