"use client";

// Client for the public hash ledger. On Cloudflare Pages with D1 it talks to /api/proofs. Anywhere else (next dev,
// a plain static host, offline) it falls back to a local ledger in localStorage and puts the signed receipt into the
// share link itself (URL fragment), so the certificate page can still check the signature in the visitor's browser.
// Only the receipt ever leaves the device: never the image or audio bytes.

import { checkSignature, parseReceipt, RECEIPT_FORMAT, RECEIPT_VERSION, type ProofReceipt, type PublicJwk } from "./crypto";
import { fromBase64Url, toBase64Url, utf8 } from "./crypto/encoding";

export interface LedgerProof {
  id: string;
  sha256: string;
  publicKeyJwk: PublicJwk;
  signature: string;
  mediaType: string;
  capturedAt: string;
  deviceSummary: string | null;
  trustScore: number | null;
  verifiedCount: number | null;
  liveCapture: boolean;
  createdAt: string;
  payload: ProofReceipt["payload"];
}

export type LedgerSource = "cloud" | "local" | "link";

export interface PublishResult {
  source: "cloud" | "local";
  proof: LedgerProof;
  url: string;
  /** The ledger already had this file, possibly under an earlier proof ID. */
  existed: boolean;
}

const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
const LOCAL_KEY = "veripulse.ledger.local.v1";

class Unavailable extends Error {}

// ---------- encoding the receipt into a link ----------

async function deflate(bytes: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer> | null> {
  if (typeof CompressionStream === "undefined") return null;
  const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function inflate(bytes: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export async function encodeReceipt(receipt: ProofReceipt): Promise<string> {
  const raw = utf8(JSON.stringify(receipt));
  const z = await deflate(raw);
  return z ? `z.${toBase64Url(z)}` : `j.${toBase64Url(raw)}`;
}

export async function decodeReceipt(token: string): Promise<ProofReceipt> {
  const [kind, data] = [token.slice(0, 2), token.slice(2)];
  if (data.length > 12_000) throw new Error("Proof in link is too large");
  const bytes = kind === "z." ? await inflate(fromBase64Url(data)) : kind === "j." ? fromBase64Url(data) : null;
  if (!bytes) throw new Error("Unknown proof encoding");
  return parseReceipt(JSON.parse(new TextDecoder().decode(bytes)));
}

// ---------- conversions ----------

export function receiptToProof(receipt: ProofReceipt, trustScore: number | null, verifiedCount: number | null = 1): LedgerProof {
  const p = receipt.payload;
  const ua = p.device.userAgent;
  const browser = /Edg\//.test(ua) ? "Edge" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "Browser";
  return {
    id: p.proofId,
    sha256: p.sha256,
    publicKeyJwk: receipt.signature.publicKeyJwk,
    signature: receipt.signature.value,
    mediaType: p.mimeType,
    capturedAt: p.capturedAt,
    deviceSummary: [p.device.platform, `${browser}${/Mobile|Android|iPhone|iPad/.test(ua) ? " (mobile)" : ""}`, p.device.timeZone].filter(Boolean).join(" · "),
    trustScore: p.liveCapture ? 100 : trustScore,
    verifiedCount,
    liveCapture: p.liveCapture,
    createdAt: new Date().toISOString(),
    payload: p,
  };
}

export function proofToReceipt(proof: LedgerProof): ProofReceipt {
  return {
    format: RECEIPT_FORMAT,
    version: RECEIPT_VERSION,
    payload: proof.payload,
    signature: { alg: "ES256", value: proof.signature, publicKeyJwk: proof.publicKeyJwk },
  };
}

/** Re-checks a ledger entry in this browser: signature, key binding, and that the stored columns match what was signed. */
export async function checkLedgerProof(proof: LedgerProof) {
  const sig = await checkSignature(proofToReceipt(proof));
  const consistent = proof.payload.sha256 === proof.sha256 && proof.payload.proofId === proof.id;
  return { valid: sig.signatureValid && sig.keyBound && consistent, ...sig, consistent };
}

// ---------- local ledger ----------

function localAll(): Record<string, LedgerProof> {
  try {
    return JSON.parse(localStorage.getItem(LOCAL_KEY) ?? "{}") as Record<string, LedgerProof>;
  } catch {
    return {};
  }
}

function localPut(proof: LedgerProof) {
  const all = localAll();
  all[proof.id] = proof;
  try {
    localStorage.setItem(LOCAL_KEY, JSON.stringify(all));
  } catch {}
}

// ---------- API ----------

async function api(path: string, init?: RequestInit): Promise<{ status: number; body: Record<string, unknown> }> {
  let res: Response;
  try {
    res = await fetch(`${base}/api/proofs${path}`, { ...init, cache: "no-store" });
  } catch {
    throw new Unavailable("offline");
  }
  // Static hosts answer with HTML 404/405 pages: that means "no ledger here", not an error.
  if (!(res.headers.get("content-type") ?? "").includes("application/json")) throw new Unavailable(String(res.status));
  return { status: res.status, body: (await res.json()) as Record<string, unknown> };
}

function shareUrl(source: "cloud" | "local", id: string, token?: string) {
  const origin = window.location.origin;
  return source === "cloud" ? `${origin}${base}/verify/${id}` : `${origin}${base}/verify/?id=${id}#p=${token}`;
}

export async function publishProof(receipt: ProofReceipt, trustScore: number | null): Promise<PublishResult> {
  try {
    const { status, body } = await api("", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ receipt, trustScore }),
    });
    if (status === 200 || status === 201 || status === 409) {
      const proof = body.proof as LedgerProof;
      return { source: "cloud", proof, url: shareUrl("cloud", proof.id), existed: status !== 201 };
    }
    throw new Error(String(body.error ?? `Ledger error ${status}`));
  } catch (err) {
    if (!(err instanceof Unavailable)) throw err;
  }
  // No ledger reachable: local ledger + self-contained link.
  const sig = await checkSignature(receipt);
  if (!sig.signatureValid || !sig.keyBound) throw new Error("This receipt's signature doesn't verify, so it can't be published.");
  const existing = localAll()[receipt.payload.proofId];
  const proof = existing ?? receiptToProof(receipt, trustScore);
  localPut(proof);
  return { source: "local", proof, url: shareUrl("local", proof.id, await encodeReceipt(receipt)), existed: Boolean(existing) };
}

export interface LookupResult {
  source: LedgerSource;
  proof: LedgerProof;
}

/** Certificate lookup: public ledger first (bumps "times verified"), then the receipt in the link, then this browser. */
export async function lookupProof(id: string, linkToken?: string | null): Promise<LookupResult | null> {
  const clean = id.trim().toUpperCase();
  try {
    const { status, body } = await api(`/${encodeURIComponent(clean)}`);
    if (status === 200) return { source: "cloud", proof: body.proof as LedgerProof };
  } catch (err) {
    if (!(err instanceof Unavailable)) throw err;
  }
  const local = localAll()[clean];
  if (linkToken) {
    const receipt = await decodeReceipt(linkToken);
    if (receipt.payload.proofId !== clean) throw new Error("The proof in this link belongs to a different ID");
    if (local) {
      local.verifiedCount = (local.verifiedCount ?? 1) + 1;
      localPut(local);
    }
    return { source: "link", proof: receiptToProof(receipt, local?.trustScore ?? null, local?.verifiedCount ?? null) };
  }
  if (local) {
    local.verifiedCount = (local.verifiedCount ?? 1) + 1;
    localPut(local);
    return { source: "local", proof: local };
  }
  return null;
}

/** Finds a public proof for a file hash (used by Verify Media). */
export async function findProofByHash(sha256: string): Promise<LookupResult | null> {
  try {
    const { status, body } = await api(`?sha256=${sha256}`);
    if (status === 200) return { source: "cloud", proof: body.proof as LedgerProof };
  } catch (err) {
    if (!(err instanceof Unavailable)) return null;
  }
  const local = Object.values(localAll()).find((p) => p.sha256 === sha256);
  return local ? { source: "local", proof: local } : null;
}
