import { canonicalJson } from "./canonical.ts";
import { sha256Text } from "./hash.ts";

export const SIGN_ALGORITHM = { name: "ECDSA", hash: "SHA-256" } as const;
const KEY_ALGORITHM = { name: "ECDSA", namedCurve: "P-256" } as const;

/** Public half of a P-256 key, as stored in receipts. Only the fields needed to rebuild the key. */
export interface PublicJwk {
  kty: "EC";
  crv: "P-256";
  x: string;
  y: string;
}

/**
 * Fresh ECDSA P-256 keypair for one capture. The private key is created NON-extractable:
 * page scripts can sign with it but can never read or export it, and it is dropped after signing.
 */
export async function generateEphemeralKeyPair(): Promise<CryptoKeyPair> {
  return crypto.subtle.generateKey(KEY_ALGORITHM, false, ["sign", "verify"]);
}

export async function exportPublicJwk(key: CryptoKey): Promise<PublicJwk> {
  const jwk = await crypto.subtle.exportKey("jwk", key);
  if (jwk.kty !== "EC" || jwk.crv !== "P-256" || !jwk.x || !jwk.y) throw new Error("Unexpected public key format");
  return { kty: "EC", crv: "P-256", x: jwk.x, y: jwk.y };
}

export async function importPublicJwk(jwk: PublicJwk): Promise<CryptoKey> {
  return crypto.subtle.importKey("jwk", { ...jwk, ext: true }, KEY_ALGORITHM, false, ["verify"]);
}

/** SHA-256 over the canonical JWK (crv, kty, x, y): a short, comparable identity for the signing key. */
export async function keyFingerprint(jwk: PublicJwk): Promise<string> {
  return sha256Text(canonicalJson({ crv: jwk.crv, kty: jwk.kty, x: jwk.x, y: jwk.y }));
}
