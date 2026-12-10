import { canonicalJson, type Json } from "./canonical.ts";
import { fromBase64Url, safeEqual, toBase64Url, utf8 } from "./encoding.ts";
import { sha256Blob } from "./hash.ts";
import {
  SIGN_ALGORITHM,
  exportPublicJwk,
  generateEphemeralKeyPair,
  importPublicJwk,
  keyFingerprint,
  type PublicJwk,
} from "./keys.ts";

export const RECEIPT_FORMAT = "veripulse-receipt";
export const RECEIPT_VERSION = 1;

/** How the media came to exist. Only "photo" and "voice" are live captures straight from the device sensors. */
export type ProofKind = "photo" | "voice" | "file";

export interface DeviceInfo {
  userAgent: string;
  language: string;
  timeZone: string;
  platform: string;
}

/** Everything the signature covers. */
export interface ProofPayload {
  proofId: string;
  kind: ProofKind;
  liveCapture: boolean;
  sha256: string;
  mimeType: string;
  size: number;
  fileName: string;
  capturedAt: string;
  capturedAtMs: number;
  device: DeviceInfo;
  keyFingerprint: string;
}

export interface ProofReceipt {
  format: typeof RECEIPT_FORMAT;
  version: typeof RECEIPT_VERSION;
  payload: ProofPayload;
  signature: {
    alg: "ES256";
    /** IEEE P1363 (r‖s, 64 bytes) as Web Crypto produces it, base64url. */
    value: string;
    publicKeyJwk: PublicJwk;
  };
}

export interface CreateProofInput {
  blob: Blob;
  kind: ProofKind;
  fileName: string;
  device: DeviceInfo;
  /** Millisecond timestamp taken the instant the blob was produced. Defaults to now. */
  capturedAtMs?: number;
}

export function newProofId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(9));
  const alphabet = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"; // Crockford base32: no I, L, O, U
  let id = "";
  for (const b of bytes) id += alphabet[b & 31];
  return `VP-${id.slice(0, 4)}-${id.slice(4, 9)}`;
}

function payloadBytes(payload: ProofPayload) {
  return utf8(canonicalJson(payload as unknown as Json));
}

/** Hash the media, sign hash + timestamp + device metadata with a brand-new ephemeral key, return the receipt. */
export async function createProof(input: CreateProofInput): Promise<ProofReceipt> {
  const capturedAtMs = input.capturedAtMs ?? Date.now();
  const [sha256, keys] = await Promise.all([sha256Blob(input.blob), generateEphemeralKeyPair()]);
  const publicKeyJwk = await exportPublicJwk(keys.publicKey);

  const payload: ProofPayload = {
    proofId: newProofId(),
    kind: input.kind,
    liveCapture: input.kind !== "file",
    sha256,
    mimeType: input.blob.type || "application/octet-stream",
    size: input.blob.size,
    fileName: input.fileName,
    capturedAt: new Date(capturedAtMs).toISOString(),
    capturedAtMs,
    device: input.device,
    keyFingerprint: await keyFingerprint(publicKeyJwk),
  };

  const signature = await crypto.subtle.sign(SIGN_ALGORITHM, keys.privateKey, payloadBytes(payload));
  return {
    format: RECEIPT_FORMAT,
    version: RECEIPT_VERSION,
    payload,
    signature: { alg: "ES256", value: toBase64Url(signature), publicKeyJwk },
  };
}

/** Narrow unknown JSON (a dropped file, pasted text) to a receipt, or explain why it isn't one. */
export function parseReceipt(raw: unknown): ProofReceipt {
  const r = raw as Partial<ProofReceipt> | null;
  if (!r || typeof r !== "object") throw new Error("Receipt is not a JSON object");
  if (r.format !== RECEIPT_FORMAT) throw new Error("Not a VeriPulse receipt");
  if (r.version !== RECEIPT_VERSION) throw new Error(`Unsupported receipt version ${String(r.version)}`);
  const p = r.payload;
  const s = r.signature;
  if (!p || typeof p !== "object" || typeof p.sha256 !== "string" || !/^[0-9a-f]{64}$/.test(p.sha256))
    throw new Error("Receipt has no valid SHA-256");
  if (typeof p.proofId !== "string" || typeof p.capturedAtMs !== "number") throw new Error("Receipt payload incomplete");
  if (!s || s.alg !== "ES256" || typeof s.value !== "string") throw new Error("Receipt signature missing");
  const k = s.publicKeyJwk;
  if (!k || k.kty !== "EC" || k.crv !== "P-256" || typeof k.x !== "string" || typeof k.y !== "string")
    throw new Error("Receipt public key missing or not P-256");
  return r as ProofReceipt;
}

export interface SignatureCheck {
  /** ECDSA signature valid over the payload for the embedded public key. */
  signatureValid: boolean;
  /** payload.keyFingerprint matches the embedded public key. */
  keyBound: boolean;
}

export async function checkSignature(receipt: ProofReceipt): Promise<SignatureCheck> {
  const jwk = receipt.signature.publicKeyJwk;
  const keyBound = safeEqual(await keyFingerprint(jwk), receipt.payload.keyFingerprint);
  let signatureValid = false;
  try {
    const key = await importPublicJwk(jwk);
    signatureValid = await crypto.subtle.verify(
      SIGN_ALGORITHM,
      key,
      fromBase64Url(receipt.signature.value),
      payloadBytes(receipt.payload),
    );
  } catch {
    signatureValid = false;
  }
  return { signatureValid, keyBound };
}

export type Verdict = "authentic" | "tampered" | "forged-receipt";

export interface VerificationResult extends SignatureCheck {
  verdict: Verdict;
  computedSha256: string;
  expectedSha256: string;
  hashMatch: boolean;
  sizeMatch: boolean;
  receipt: ProofReceipt;
}

/**
 * Full check of a file against its receipt:
 *  - forged-receipt: the receipt itself was edited or signed with a different key, so nothing in it can be trusted
 *  - tampered:       receipt is genuine but the file's bytes differ from what was signed
 *  - authentic:      genuine receipt and byte-identical file
 */
export async function verifyFile(file: Blob, receipt: ProofReceipt): Promise<VerificationResult> {
  const [computedSha256, sig] = await Promise.all([sha256Blob(file), checkSignature(receipt)]);
  const expectedSha256 = receipt.payload.sha256;
  const hashMatch = safeEqual(computedSha256, expectedSha256);
  const verdict: Verdict = !(sig.signatureValid && sig.keyBound) ? "forged-receipt" : hashMatch ? "authentic" : "tampered";
  return {
    ...sig,
    verdict,
    computedSha256,
    expectedSha256,
    hashMatch,
    sizeMatch: file.size === receipt.payload.size,
    receipt,
  };
}
