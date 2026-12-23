import { describe, expect, it } from "vitest";
import { emailSchema, mobileSchema, nameSchema, otpSchema } from "./schema";

describe("emailSchema", () => {
  it("trims and lowercases", () => {
    expect(emailSchema.parse("  Asha@Example.COM ")).toBe("asha@example.com");
  });
  it.each(["", "asha", "asha@", "@example.com"])("rejects %j", (v) => {
    expect(emailSchema.safeParse(v).success).toBe(false);
  });
});

describe("mobileSchema", () => {
  it.each(["9876543210", "+91 98765 43210", "09876543210"])(
    "normalizes %j",
    (v) => {
      expect(mobileSchema.parse(v)).toBe("+919876543210");
    },
  );
  it("rejects an invalid number with a message", () => {
    const r = mobileSchema.safeParse("1234567890");
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.message).toBe(
      "Enter a valid 10-digit mobile number",
    );
  });
});

describe("otpSchema", () => {
  it("accepts 6 digits, trimmed", () => {
    expect(otpSchema.parse(" 123456 ")).toBe("123456");
  });
  it.each(["12345", "1234567", "12a456", ""])("rejects %j", (v) => {
    expect(otpSchema.safeParse(v).success).toBe(false);
  });
});

describe("nameSchema", () => {
  it("trims", () => {
    expect(nameSchema.parse("  Asha Rao ")).toBe("Asha Rao");
  });
  it.each(["", " A ", "x".repeat(61)])("rejects %j", (v) => {
    expect(nameSchema.safeParse(v).success).toBe(false);
  });
});
