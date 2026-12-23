import { randomInt } from "node:crypto";

// Crockford base32 (no I, L, O, U): easy to read out and type into a UPI note.
const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

/** "RP" for buys, "WD" for sells, then 8 random characters (~40 bits). */
export function newReference(prefix: "RP" | "WD"): string {
  let ref = prefix;
  for (let i = 0; i < 8; i++) ref += ALPHABET[randomInt(ALPHABET.length)];
  return ref;
}
