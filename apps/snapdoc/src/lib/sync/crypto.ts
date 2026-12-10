// End-to-end encrypted sync. A sync code (120 random bits) never leaves your devices. From it we derive
//   • vaultId: SHA-256 → the only thing the server sees to group your records, and
//   • an AES-256-GCM key (HKDF) that encrypts each text-only document record before upload.
// The server stores opaque ciphertext: it can't read titles, OCR text or amounts. Images are never uploaded at all.

import { fromBase64Url, gunzipText, gzipText, toBase64Url } from "../bytes.ts";

const CROCKFORD = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
export const SYNC_CODE = /^[0-9A-HJKMNP-TV-Z]{4}(?:-[0-9A-HJKMNP-TV-Z]{4}){5}$/;
export const VAULT_ID = /^[0-9a-f]{64}$/;
/** Max size of one encrypted record (base64url). */
export const MAX_CIPHERTEXT = 96 * 1024;

/** 24 Crockford characters (120 bits), shown as XXXX-XXXX-XXXX-XXXX-XXXX-XXXX. */
export function newSyncCode(random: (n: number) => Uint8Array = (n) => crypto.getRandomValues(new Uint8Array(n))): string {
  const chars = [...random(24)].map((b) => CROCKFORD[b & 31]).join("");
  return chars.match(/.{4}/g)!.join("-");
}

/** Accepts lower case, spaces and the usual look-alikes (O→0, I/L→1), as Crockford base32 intends. */
export function normalizeSyncCode(input: string): string | null {
  const raw = input.toUpperCase().replace(/[^0-9A-Z]/g, "").replace(/O/g, "0").replace(/[IL]/g, "1").replace(/U/g, "V");
  if (raw.length !== 24) return null;
  const code = raw.match(/.{4}/g)!.join("-");
  return SYNC_CODE.test(code) ? code : null;
}

export interface SyncKeys {
  vaultId: string;
  key: CryptoKey;
}

export async function deriveSyncKeys(code: string): Promise<SyncKeys> {
  const enc = new TextEncoder();
  const idHash = new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(`snapdoc-sync-id:${code}`)));
  const vaultId = [...idHash].map((b) => b.toString(16).padStart(2, "0")).join("");
  const base = await crypto.subtle.importKey("raw", enc.encode(code), "HKDF", false, ["deriveKey"]);
  const key = await crypto.subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt: enc.encode("snapdoc-sync-v1"), info: enc.encode("aes-gcm-key") },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
  return { vaultId, key };
}

/** gzip → AES-GCM → base64url(iv ‖ ciphertext). */
export async function sealItem(key: CryptoKey, value: unknown): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plain = await gzipText(JSON.stringify(value));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, plain as BufferSource));
  const out = new Uint8Array(iv.length + ct.length);
  out.set(iv);
  out.set(ct, iv.length);
  return toBase64Url(out);
}

export async function openItem<T = unknown>(key: CryptoKey, sealed: string): Promise<T> {
  const bytes = fromBase64Url(sealed);
  if (bytes.length < 13) throw new Error("Corrupt sync item");
  const plain = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: bytes.subarray(0, 12) as BufferSource }, key, bytes.subarray(12) as BufferSource));
  return JSON.parse(await gunzipText(plain, 4 * 1024 * 1024)) as T;
}
