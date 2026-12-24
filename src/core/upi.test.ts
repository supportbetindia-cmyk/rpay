import { describe, expect, it } from "vitest";
import { ValidationError } from "./errors";
import { paise } from "./money";
import {
  isUpiId,
  normalizeUpiId,
  upiAppLink,
  UPI_APPS,
  upiPayUri,
} from "./upi";

describe("isUpiId", () => {
  it.each(["MyShop@okaxis", "rpay.simulated@nopsp", "a-b_c.d@ybl"])(
    "accepts %j",
    (v) => {
      expect(isUpiId(v)).toBe(true);
    },
  );
  it.each(["myshop@", "@okaxis", "my shop@okaxis", "x@ok axis"])(
    "rejects %j",
    (v) => {
      expect(isUpiId(v)).toBe(false);
    },
  );
});

describe("normalizeUpiId", () => {
  it("trims and lowercases", () => {
    expect(normalizeUpiId("  MyShop@OkAxis ")).toBe("myshop@okaxis");
  });
});

describe("upiPayUri", () => {
  const base = {
    upiId: "rpay.simulated@nopsp",
    payeeName: "RPay (simulated)",
    reference: "RP7K2Q9XAB",
  };

  it("prefills payee, exact amount, reference and currency", () => {
    expect(upiPayUri({ ...base, amount: paise(50_000n) })).toBe(
      "upi://pay?pa=rpay.simulated@nopsp&pn=RPay%20(simulated)&am=500.00&tn=RP7K2Q9XAB&cu=INR",
    );
  });

  it.each([
    [1n, "0.01"],
    [10_005n, "100.05"],
    [123_450n, "1234.50"],
    [5_000_000n, "50000.00"],
  ])(
    "formats %s paise as am=%s (no grouping, always 2 decimals)",
    (value, am) => {
      expect(upiPayUri({ ...base, amount: paise(value) })).toContain(
        `&am=${am}&`,
      );
    },
  );

  it("encodes characters that would break the link", () => {
    const uri = upiPayUri({
      ...base,
      payeeName: "A&B=C #1",
      amount: paise(100n),
    });
    expect(uri).toContain("pn=A%26B%3DC%20%231&");
  });

  it.each([
    "no-at-sign",
    "a@",
    "@nopsp",
    "a b@nopsp",
    "a@no psp",
    "x@nopsp&am=1",
  ])("refuses a malformed UPI ID %j instead of building a bad QR", (upiId) => {
    expect(() => upiPayUri({ ...base, upiId, amount: paise(100n) })).toThrow(
      ValidationError,
    );
  });

  it("leaves out amount and reference when not given (admin preview QR)", () => {
    expect(upiPayUri({ upiId: base.upiId, payeeName: "Shop" })).toBe(
      "upi://pay?pa=rpay.simulated@nopsp&pn=Shop&cu=INR",
    );
  });
});

describe("upiAppLink", () => {
  const uri = upiPayUri({
    upiId: "shop@okaxis",
    payeeName: "Shop",
    amount: paise(50_000n),
    reference: "RP123",
  });

  it("keeps the whole payment and swaps only the app", () => {
    expect(upiAppLink(uri, "phonepe://pay")).toBe(
      "phonepe://pay?pa=shop@okaxis&pn=Shop&am=500.00&tn=RP123&cu=INR",
    );
    expect(upiAppLink(uri, "tez://upi/pay")).toBe(
      "tez://upi/pay?pa=shop@okaxis&pn=Shop&am=500.00&tn=RP123&cu=INR",
    );
  });

  it("leaves the standard link as the fallback", () => {
    const any = UPI_APPS.find((a) => a.name === "Any UPI app");
    expect(any && upiAppLink(uri, any.scheme)).toBe(uri);
  });
});
