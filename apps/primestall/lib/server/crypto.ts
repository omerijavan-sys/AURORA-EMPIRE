// Web Crypto helpers (Workers and Node 20+ both provide crypto.subtle).

import type { Env } from "./env.ts";

const enc = new TextEncoder();

export function toHex(buf: ArrayBuffer | Uint8Array): string {
  const b = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = "";
  for (const x of b) s += x.toString(16).padStart(2, "0");
  return s;
}

export function toBase64Url(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function fromBase64Url(s: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]*$/.test(s)) return null;
  try {
    const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4));
    return Uint8Array.from(bin, (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
}

export function randomToken(bytes = 32): string {
  return toBase64Url(crypto.getRandomValues(new Uint8Array(bytes)));
}

export async function sha256Hex(s: string): Promise<string> {
  return toHex(await crypto.subtle.digest("SHA-256", enc.encode(s)));
}

async function hmac(alg: "SHA-256" | "SHA-512", key: string, data: string): Promise<Uint8Array> {
  const k = await crypto.subtle.importKey("raw", enc.encode(key), { name: "HMAC", hash: alg }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", k, enc.encode(data)));
}

/** Compares two strings without leaking where they differ. */
export function timingSafeEqual(a: string, b: string): boolean {
  const ab = enc.encode(a);
  const bb = enc.encode(b);
  let diff = ab.length ^ bb.length;
  const n = Math.max(ab.length, bb.length);
  for (let i = 0; i < n; i++) diff |= (ab[i] ?? 0) ^ (bb[i] ?? 0);
  return diff === 0;
}

/**
 * Paystack signs the exact raw request body with HMAC-SHA512 using the secret key and sends the hex digest in
 * `x-paystack-signature`. Verify over the raw text, before any JSON parsing.
 */
export async function verifyPaystackSignature(rawBody: string, signature: string | null, secretKey: string): Promise<boolean> {
  if (!signature || !secretKey || !/^[0-9a-f]{128}$/i.test(signature.trim())) return false;
  const expected = toHex(await hmac("SHA-512", secretKey, rawBody));
  return timingSafeEqual(expected, signature.trim().toLowerCase());
}

export async function paystackSignature(rawBody: string, secretKey: string): Promise<string> {
  return toHex(await hmac("SHA-512", secretKey, rawBody));
}

// ---------- signed, expiring download links ----------

const MOCK_LINK_SECRET = "primestall-mock-mode-links-are-not-secret";

export async function linkSecret(env: Env): Promise<string> {
  if (env.DOWNLOAD_SECRET && env.DOWNLOAD_SECRET.length >= 16) return env.DOWNLOAD_SECRET;
  if (env.PAYSTACK_SECRET_KEY) return toHex(await hmac("SHA-256", env.PAYSTACK_SECRET_KEY, "primestall-download-links-v1"));
  return MOCK_LINK_SECRET;
}

export interface LinkClaims {
  ref: string; // order reference
  item: "main" | "bump";
  exp: number; // ms since epoch
}

export async function signLink(claims: LinkClaims, secret: string): Promise<string> {
  const payload = toBase64Url(enc.encode(JSON.stringify([claims.ref, claims.item, claims.exp])));
  const sig = toBase64Url(await hmac("SHA-256", secret, "dl1." + payload));
  return `${payload}.${sig}`;
}

export async function verifyLink(token: string, secret: string, now: number): Promise<LinkClaims | null> {
  if (typeof token !== "string" || token.length > 400) return null;
  const [payload, sig, extra] = token.split(".");
  if (!payload || !sig || extra !== undefined) return null;
  const expected = toBase64Url(await hmac("SHA-256", secret, "dl1." + payload));
  if (!timingSafeEqual(expected, sig)) return null;
  const bytes = fromBase64Url(payload);
  if (!bytes) return null;
  try {
    const [ref, item, exp] = JSON.parse(new TextDecoder().decode(bytes)) as [unknown, unknown, unknown];
    if (typeof ref !== "string" || (item !== "main" && item !== "bump") || typeof exp !== "number") return null;
    if (now > exp) return null;
    return { ref, item, exp };
  } catch {
    return null;
  }
}

/** Order references double as Paystack references: unguessable, URL-safe, ≤ 100 chars. */
export function newReference(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(20));
  let s = "PS";
  for (const b of bytes) s += alphabet[b & 31];
  return s;
}

export const REFERENCE_RE = /^PS[A-Z2-9]{20}$/;
