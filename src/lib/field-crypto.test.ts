import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { makeFieldCrypto } from "./field-crypto";

const newKey = () => randomBytes(32).toString("base64");
const ACCOUNT = "123456789012";

describe("makeFieldCrypto", () => {
  const crypto = makeFieldCrypto(newKey());

  it("decrypts what it encrypted", () => {
    expect(crypto.decrypt(crypto.encrypt(ACCOUNT))).toBe(ACCOUNT);
  });

  it("encrypts the same number differently each time, never containing it", () => {
    const a = crypto.encrypt(ACCOUNT);
    const b = crypto.encrypt(ACCOUNT);
    expect(a).not.toBe(b);
    expect(a).toMatch(/^v1:[^:]+:[^:]+:[^:]+$/);
    for (const text of [a, b]) {
      expect(text).not.toContain(ACCOUNT);
      expect(
        Buffer.from(text.split(":")[3]!, "base64").toString(),
      ).not.toContain(ACCOUNT);
    }
  });

  it("refuses a tampered value", () => {
    const [v, iv, tag, data] = crypto.encrypt(ACCOUNT).split(":") as [
      string,
      string,
      string,
      string,
    ];
    const bytes = Buffer.from(data, "base64");
    bytes[0] = bytes[0]! ^ 1; // flip one bit of the ciphertext
    expect(() =>
      crypto.decrypt([v, iv, tag, bytes.toString("base64")].join(":")),
    ).toThrow();
  });

  it("refuses text that isn't its format", () => {
    expect(() => crypto.decrypt("123456789012")).toThrow(
      "Unreadable ciphertext",
    );
  });

  it("can't be decrypted with a different key", () => {
    const other = makeFieldCrypto(newKey());
    expect(() => other.decrypt(crypto.encrypt(ACCOUNT))).toThrow();
  });

  it("hashes the same input the same way, and differently under another key", () => {
    const other = makeFieldCrypto(newKey());
    expect(crypto.hash(ACCOUNT)).toBe(crypto.hash(ACCOUNT));
    expect(crypto.hash(ACCOUNT)).toMatch(/^[0-9a-f]{64}$/);
    expect(crypto.hash("123456789013")).not.toBe(crypto.hash(ACCOUNT));
    expect(other.hash(ACCOUNT)).not.toBe(crypto.hash(ACCOUNT));
  });

  it("refuses a key that isn't 32 bytes", () => {
    expect(() => makeFieldCrypto(randomBytes(16).toString("base64"))).toThrow(
      "must be 32 bytes",
    );
  });
});
