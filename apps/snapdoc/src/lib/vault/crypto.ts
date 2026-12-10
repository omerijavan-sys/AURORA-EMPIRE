// Vault encryption at rest. Every document record and every page image is sealed with AES-256-GCM before it is
// written to IndexedDB. The data key is created on this device and never leaves it:
//   • without a passcode it is stored in IndexedDB as a CryptoKey object (the browser keeps it; files copied out of the
//     profile show only ciphertext);
//   • with a passcode it is stored wrapped by a key derived with PBKDF2-SHA256 (310,000 rounds), and only lives in
//     memory after you unlock.

import { fromBase64Url, toBase64Url } from "../bytes.ts";

export const PBKDF2_ROUNDS = 310_000;

export interface WrappedKey {
  salt: string; // base64url
  iv: string;
  wrapped: string; // AES-GCM(raw data key)
  rounds: number;
  /** Encrypted known value, so a wrong passcode is reported clearly. */
  check: string;
}

export async function newDataKey(): Promise<CryptoKey> {
  return crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, true, ["encrypt", "decrypt"]);
}

export async function seal(key: CryptoKey, plain: Uint8Array): Promise<Uint8Array> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, plain as BufferSource));
  const out = new Uint8Array(12 + ct.length);
  out.set(iv);
  out.set(ct, 12);
  return out;
}

export async function unseal(key: CryptoKey, sealed: Uint8Array): Promise<Uint8Array> {
  if (sealed.length < 13) throw new Error("Corrupt vault item");
  return new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: sealed.subarray(0, 12) as BufferSource }, key, sealed.subarray(12) as BufferSource));
}

export const sealJson = (key: CryptoKey, value: unknown) => seal(key, new TextEncoder().encode(JSON.stringify(value)));
export async function unsealJson<T>(key: CryptoKey, sealed: Uint8Array): Promise<T> {
  return JSON.parse(new TextDecoder().decode(await unseal(key, sealed))) as T;
}

async function passKey(passcode: string, salt: Uint8Array, rounds: number): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(passcode.normalize("NFKC")), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt: salt as BufferSource, iterations: rounds }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}

const CHECK = "snapdoc-vault-ok";

export async function wrapDataKey(dataKey: CryptoKey, passcode: string, rounds = PBKDF2_ROUNDS): Promise<WrappedKey> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const kek = await passKey(passcode, salt, rounds);
  const raw = new Uint8Array(await crypto.subtle.exportKey("raw", dataKey));
  const sealed = await seal(kek, raw);
  raw.fill(0);
  const check = await seal(dataKey, new TextEncoder().encode(CHECK));
  return { salt: toBase64Url(salt), iv: "", wrapped: toBase64Url(sealed), rounds, check: toBase64Url(check) };
}

/** Throws "Wrong passcode" when the passcode doesn't open the key. */
export async function unwrapDataKey(w: WrappedKey, passcode: string): Promise<CryptoKey> {
  const kek = await passKey(passcode, fromBase64Url(w.salt), w.rounds);
  let raw: Uint8Array;
  try {
    raw = await unseal(kek, fromBase64Url(w.wrapped));
  } catch {
    throw new Error("Wrong passcode");
  }
  const key = await crypto.subtle.importKey("raw", raw as BufferSource, { name: "AES-GCM" }, true, ["encrypt", "decrypt"]);
  raw.fill(0);
  const ok = new TextDecoder().decode(await unseal(key, fromBase64Url(w.check)));
  if (ok !== CHECK) throw new Error("Wrong passcode");
  return key;
}
