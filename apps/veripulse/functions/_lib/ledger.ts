// Ledger logic shared by the Cloudflare Pages Functions and the Node tests. No Cloudflare APIs in here:
// storage goes through the LedgerStore interface (D1 in production, in-memory when no D1 binding exists).

import { canonicalJson, type Json } from "../../src/lib/crypto/canonical.ts";
import { checkSignature, parseReceipt, type ProofReceipt } from "../../src/lib/crypto/receipt.ts";
import { sha256Text } from "../../src/lib/crypto/hash.ts";
import type { D1Database } from "./types.ts";

export const MAX_BODY_BYTES = 16 * 1024;
const PROOF_ID = /^VP-[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{5}$/;
const SHA256 = /^[0-9a-f]{64}$/;

export interface ProofRow {
  id: string;
  sha256_hash: string;
  public_key_jwk: string;
  signature: string;
  media_type: string;
  captured_at: string;
  device_summary: string | null;
  trust_score: number | null;
  verified_count: number;
  payload: string;
  live_capture: number;
  created_at: string;
}

/** Public JSON shape of a ledger entry. */
export interface LedgerProof {
  id: string;
  sha256: string;
  publicKeyJwk: unknown;
  signature: string;
  mediaType: string;
  capturedAt: string;
  deviceSummary: string | null;
  trustScore: number | null;
  verifiedCount: number;
  liveCapture: boolean;
  createdAt: string;
  payload: unknown;
}

export interface LedgerStore {
  readonly kind: "d1" | "memory";
  insert(row: Omit<ProofRow, "verified_count" | "created_at">): Promise<void>;
  byId(id: string): Promise<ProofRow | null>;
  bySha(sha: string): Promise<ProofRow | null>;
  bumpAndGet(id: string): Promise<ProofRow | null>;
  /** Adds one to this client's counter for the window and returns the new count. */
  hit(ipHash: string, window: number): Promise<number>;
}

export function toPublic(r: ProofRow): LedgerProof {
  return {
    id: r.id,
    sha256: r.sha256_hash,
    publicKeyJwk: JSON.parse(r.public_key_jwk),
    signature: r.signature,
    mediaType: r.media_type,
    capturedAt: r.captured_at,
    deviceSummary: r.device_summary,
    trustScore: r.trust_score,
    verifiedCount: r.verified_count,
    liveCapture: r.live_capture === 1,
    createdAt: r.created_at,
    payload: JSON.parse(r.payload),
  };
}

// ---------- stores ----------

export class D1Store implements LedgerStore {
  readonly kind = "d1" as const;
  private db: D1Database;
  constructor(db: D1Database) {
    this.db = db;
  }
  async insert(r: Omit<ProofRow, "verified_count" | "created_at">) {
    await this.db
      .prepare(
        `INSERT INTO proofs (id, sha256_hash, public_key_jwk, signature, media_type, captured_at, device_summary, trust_score, payload, live_capture)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(r.id, r.sha256_hash, r.public_key_jwk, r.signature, r.media_type, r.captured_at, r.device_summary, r.trust_score, r.payload, r.live_capture)
      .run();
  }
  byId(id: string) {
    return this.db.prepare("SELECT * FROM proofs WHERE id = ?").bind(id).first<ProofRow>();
  }
  bySha(sha: string) {
    return this.db.prepare("SELECT * FROM proofs WHERE sha256_hash = ?").bind(sha).first<ProofRow>();
  }
  bumpAndGet(id: string) {
    return this.db.prepare("UPDATE proofs SET verified_count = COALESCE(verified_count, 0) + 1 WHERE id = ? RETURNING *").bind(id).first<ProofRow>();
  }
  async hit(ipHash: string, window: number) {
    const row = await this.db
      .prepare(
        `INSERT INTO publish_rate (ip_hash, window, count) VALUES (?, ?, 1)
         ON CONFLICT (ip_hash, window) DO UPDATE SET count = count + 1 RETURNING count`,
      )
      .bind(ipHash, window)
      .first<{ count: number }>();
    return row?.count ?? 1;
  }
}

/** Used when no D1 binding exists (e.g. `wrangler pages dev` without --d1). Lives only as long as the worker isolate. */
export class MemoryStore implements LedgerStore {
  readonly kind = "memory" as const;
  private rows = new Map<string, ProofRow>();
  private rates = new Map<string, number>();
  async insert(r: Omit<ProofRow, "verified_count" | "created_at">) {
    if (this.rows.has(r.id) || [...this.rows.values()].some((x) => x.sha256_hash === r.sha256_hash)) throw new Error("UNIQUE constraint failed");
    this.rows.set(r.id, { ...r, verified_count: 1, created_at: new Date().toISOString() });
  }
  async byId(id: string) {
    return this.rows.get(id) ?? null;
  }
  async bySha(sha: string) {
    return [...this.rows.values()].find((r) => r.sha256_hash === sha) ?? null;
  }
  async bumpAndGet(id: string) {
    const r = this.rows.get(id);
    if (!r) return null;
    r.verified_count += 1;
    return r;
  }
  async hit(ipHash: string, window: number) {
    const k = `${ipHash}:${window}`;
    const n = (this.rates.get(k) ?? 0) + 1;
    this.rates.set(k, n);
    return n;
  }
}

const memory = new MemoryStore();
export function storeFor(db: D1Database | undefined): LedgerStore {
  return db ? new D1Store(db) : memory;
}

// ---------- HTTP helpers ----------

export function json(body: unknown, status = 200, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      ...extra,
    },
  });
}

function clip(s: string | undefined, n: number): string {
  return (s ?? "").replace(/[\u0000-\u001f]/g, " ").slice(0, n);
}

/** A short device line for the certificate, derived from the signed payload (not trusted client input). */
export function deviceSummary(device: { platform?: string; timeZone?: string; userAgent?: string }): string {
  const ua = device.userAgent ?? "";
  const browser = /Edg\//.test(ua) ? "Edge" : /OPR\//.test(ua) ? "Opera" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "Browser";
  const mobile = /Mobile|Android|iPhone|iPad/.test(ua) ? " (mobile)" : "";
  return clip([device.platform, `${browser}${mobile}`, device.timeZone].filter(Boolean).join(" · "), 160);
}

// ---------- handlers ----------

export interface PublishOptions {
  ip: string;
  salt?: string;
  limitPerHour?: number;
  now?: number;
}

/** POST /api/proofs — body: { receipt, trustScore? }. Only hashes, keys, signatures and the signed payload are accepted. */
export async function handlePublish(request: Request, store: LedgerStore, opts: PublishOptions): Promise<Response> {
  const now = opts.now ?? Date.now();
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > MAX_BODY_BYTES) return json({ error: "Body too large. Send the receipt only, never the media file." }, 413);
  const ctype = request.headers.get("content-type") ?? "";
  if (!ctype.includes("application/json")) return json({ error: "Expected application/json" }, 415);

  const text = await request.text();
  if (text.length > MAX_BODY_BYTES) return json({ error: "Body too large. Send the receipt only, never the media file." }, 413);

  const limit = opts.limitPerHour ?? 20;
  const ipHash = (await sha256Text(`${opts.salt ?? "veripulse"}|${opts.ip}`)).slice(0, 32);
  const count = await store.hit(ipHash, Math.floor(now / 3_600_000));
  if (count > limit) return json({ error: "Too many proofs published from this network this hour. Try again later." }, 429, { "retry-after": "3600" });

  let body: { receipt?: unknown; trustScore?: unknown };
  try {
    body = JSON.parse(text);
  } catch {
    return json({ error: "Invalid JSON" }, 400);
  }

  let receipt: ProofReceipt;
  try {
    receipt = parseReceipt(body.receipt);
  } catch (err) {
    return json({ error: (err as Error).message }, 400);
  }
  const p = receipt.payload;
  if (!PROOF_ID.test(p.proofId)) return json({ error: "Malformed proof ID" }, 400);
  if (!SHA256.test(p.sha256)) return json({ error: "Malformed SHA-256" }, 400);
  if (!Number.isFinite(p.capturedAtMs) || p.capturedAtMs > now + 5 * 60_000) return json({ error: "Capture time is in the future" }, 400);
  if (typeof p.mimeType !== "string" || p.mimeType.length > 100) return json({ error: "Bad media type" }, 400);

  // The server re-checks the ECDSA signature: unsigned or edited receipts never reach the ledger.
  const sig = await checkSignature(receipt);
  if (!sig.signatureValid || !sig.keyBound) return json({ error: "Signature does not verify against the receipt's public key" }, 422);

  const existing = (await store.byId(p.proofId)) ?? (await store.bySha(p.sha256));
  if (existing) {
    const same = existing.id === p.proofId && existing.sha256_hash === p.sha256;
    return json({ proof: toPublic(existing), store: store.kind, existed: true }, same ? 200 : 409);
  }

  // Live captures are cryptographically verified by definition; other scores are the publisher's own estimate.
  const reported = typeof body.trustScore === "number" && Number.isFinite(body.trustScore) ? Math.round(Math.min(99, Math.max(0, body.trustScore))) : null;
  const trustScore = p.liveCapture ? 100 : reported;

  try {
    await store.insert({
      id: p.proofId,
      sha256_hash: p.sha256,
      public_key_jwk: canonicalJson(receipt.signature.publicKeyJwk as unknown as Json),
      signature: receipt.signature.value,
      media_type: p.mimeType,
      captured_at: p.capturedAt,
      device_summary: deviceSummary(p.device ?? {}),
      trust_score: trustScore,
      payload: canonicalJson(p as unknown as Json),
      live_capture: p.liveCapture ? 1 : 0,
    });
  } catch {
    const race = (await store.byId(p.proofId)) ?? (await store.bySha(p.sha256));
    if (race) return json({ proof: toPublic(race), store: store.kind, existed: true }, 409);
    return json({ error: "Could not store the proof" }, 500);
  }
  const row = await store.byId(p.proofId);
  return json({ proof: toPublic(row!), store: store.kind, existed: false }, 201);
}

/** GET /api/proofs/:id — public certificate lookup; counts as one verification. */
export async function handleGet(id: string, store: LedgerStore): Promise<Response> {
  const clean = id.trim().toUpperCase();
  if (!PROOF_ID.test(clean)) return json({ error: "Malformed proof ID" }, 400);
  const row = await store.bumpAndGet(clean);
  if (!row) return json({ error: "No proof with that ID on this ledger" }, 404);
  return json({ proof: toPublic(row), store: store.kind });
}

/** GET /api/proofs?sha256=… — lets Verify Media find a public proof for a file. Doesn't bump the counter. */
export async function handleFindByHash(sha: string, store: LedgerStore): Promise<Response> {
  const clean = sha.trim().toLowerCase();
  if (!SHA256.test(clean)) return json({ error: "Malformed SHA-256" }, 400);
  const row = await store.bySha(clean);
  if (!row) return json({ error: "Not on this ledger" }, 404);
  return json({ proof: toPublic(row), store: store.kind });
}
