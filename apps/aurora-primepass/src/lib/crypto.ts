/**
 * Link signing with the seller's own ECDSA P-256 key (WebCrypto, no dependencies).
 *
 * What this proves: the link was created by whoever holds a given key and has not been edited since.
 * What it does NOT prove: who that person really is. The seller ID (a fingerprint of the key) lets a buyer
 * compare against an ID the seller shared another way, e.g. on their Primegram profile.
 */
const ALG = { name: 'ECDSA', namedCurve: 'P-256' } as const;
const SIGN = { name: 'ECDSA', hash: 'SHA-256' } as const;
const enc = new TextEncoder();

export interface PublicKey { x: string; y: string }
export interface StoredKey { priv: JsonWebKey; pub: PublicKey }

export function toB64u(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function fromB64u(text: string): Uint8Array {
  const b = atob(text.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((text.length + 3) % 4));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
}

export function cryptoAvailable(): boolean {
  return typeof crypto !== 'undefined' && !!crypto.subtle;
}

export async function generateKey(): Promise<StoredKey> {
  const pair = await crypto.subtle.generateKey(ALG, true, ['sign', 'verify']);
  const priv = await crypto.subtle.exportKey('jwk', pair.privateKey);
  return { priv, pub: { x: priv.x!, y: priv.y! } };
}

export async function signText(priv: JsonWebKey, text: string): Promise<string> {
  const key = await crypto.subtle.importKey('jwk', priv, ALG, false, ['sign']);
  return toB64u(new Uint8Array(await crypto.subtle.sign(SIGN, key, enc.encode(text))));
}

export async function verifyText(pub: PublicKey, text: string, sig: string): Promise<boolean> {
  try {
    const key = await crypto.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', x: pub.x, y: pub.y, ext: true }, ALG, false, ['verify']);
    return await crypto.subtle.verify(SIGN, key, fromB64u(sig) as BufferSource, enc.encode(text));
  } catch {
    return false;
  }
}

export async function sha256Hex(text: string): Promise<string> {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(text)));
  return [...d].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Human-comparable seller ID derived from the public key, e.g. PP-7F3A-91C2-0B8E. */
export async function sellerIdOf(pub: PublicKey): Promise<string> {
  const h = (await sha256Hex(`${pub.x}.${pub.y}`)).slice(0, 12).toUpperCase();
  return `PP-${h.slice(0, 4)}-${h.slice(4, 8)}-${h.slice(8, 12)}`;
}
