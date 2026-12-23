import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  hkdfSync,
  randomBytes,
} from "node:crypto";

const b64 = (b: Buffer) => b.toString("base64");

/**
 * AES-256-GCM for bank account numbers (rule W14). Output: "v1:<iv>:<tag>:<data>", base64 parts.
 * The "v1" lets a future key rotation tell old ciphertext from new.
 */
export function makeFieldCrypto(keyBase64: string) {
  const key = Buffer.from(keyBase64, "base64");
  if (key.length !== 32)
    throw new Error("FIELD_ENCRYPTION_KEY must be 32 bytes");
  // A separate key for hashing, derived from the main one, so the two uses never share a key.
  const hashKey = Buffer.from(
    hkdfSync("sha256", key, "", "rpay:field-hash", 32),
  );

  return {
    encrypt(plain: string): string {
      const iv = randomBytes(12); // fresh per call: the same number never encrypts the same way twice
      const cipher = createCipheriv("aes-256-gcm", key, iv);
      const data = Buffer.concat([
        cipher.update(plain, "utf8"),
        cipher.final(),
      ]);
      return ["v1", b64(iv), b64(cipher.getAuthTag()), b64(data)].join(":");
    },

    decrypt(text: string): string {
      const [version, iv, tag, data] = text.split(":");
      if (version !== "v1" || !iv || !tag || !data)
        throw new Error("Unreadable ciphertext");
      const decipher = createDecipheriv(
        "aes-256-gcm",
        key,
        Buffer.from(iv, "base64"),
      );
      decipher.setAuthTag(Buffer.from(tag, "base64")); // tampered or wrong key → final() throws
      return Buffer.concat([
        decipher.update(Buffer.from(data, "base64")),
        decipher.final(),
      ]).toString("utf8");
    },

    /** Same input → same output. Lets the DB spot "this account is already saved" without storing it. */
    hash(value: string): string {
      return createHmac("sha256", hashKey).update(value).digest("hex");
    },
  };
}

export type FieldCrypto = ReturnType<typeof makeFieldCrypto>;
