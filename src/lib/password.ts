// Placeholder until Firebase Auth holds passwords (email/password linked to the phone account).
// The browser only ever keeps a salted PBKDF2 hash, never the password itself.
import type { PasswordHash } from "./store";

export const MIN_PASSWORD = 8;
const ROUNDS = 210_000;

const toHex = (b: ArrayBuffer | Uint8Array) => Array.from(b instanceof Uint8Array ? b : new Uint8Array(b), (x) => x.toString(16).padStart(2, "0")).join("");
const fromHex = (h: string) => new Uint8Array(h.match(/../g)?.map((x) => parseInt(x, 16)) ?? []);

/** Pages served over plain http (not localhost) have no WebCrypto, so passwords can't be set there. */
export const canHash = () => typeof crypto !== "undefined" && !!crypto.subtle;

async function derive(password: string, salt: Uint8Array<ArrayBuffer>) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  return toHex(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: ROUNDS }, key, 256));
}

export async function hashPassword(password: string): Promise<PasswordHash> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return { salt: toHex(salt), hash: await derive(password, salt), setAt: Date.now() };
}

export async function checkPassword(password: string, stored: PasswordHash) {
  const hash = await derive(password, fromHex(stored.salt));
  // Same length always; compare every character so timing doesn't hint at how much matched.
  let diff = hash.length ^ stored.hash.length;
  for (let i = 0; i < hash.length; i++) diff |= hash.charCodeAt(i) ^ (stored.hash.charCodeAt(i) || 0);
  return diff === 0;
}
