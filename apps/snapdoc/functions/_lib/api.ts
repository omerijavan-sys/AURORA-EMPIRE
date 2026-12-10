// Server logic for SnapDoc's optional cloud sync, shared by the Cloudflare Pages Function and the Node tests.
// No Cloudflare APIs here: storage goes through the Store interface (D1 in production, in-memory without a binding).
//
//   GET/POST /api/docs   end-to-end encrypted, text-only document records keyed by a hashed sync code.
//                        Document images never reach this endpoint (and a record is capped at 96 KB, far below any scan).

import { MAX_CIPHERTEXT, VAULT_ID } from "../../src/lib/sync/crypto.ts";
import type { D1Database } from "./types.ts";

export interface DocRow {
  doc_id: string;
  ciphertext: string;
  updated_at: number;
  deleted: number;
  /** Server clock (µs-ish, strictly increasing) when the row was last written; pull cursors use this. */
  stored_at: number;
}

export interface Store {
  readonly kind: "d1" | "memory";
  since(vault: string, cursor: number, limit: number): Promise<DocRow[]>;
  count(vault: string): Promise<number>;
  /** Last write wins: keeps the stored row when it is newer than the incoming one. */
  upsert(vault: string, row: DocRow): Promise<void>;
  /** Adds one to this client's counter for the bucket and window, and returns the new count. */
  hit(ipHash: string, bucket: string, window: number): Promise<number>;
}

export class D1Store implements Store {
  readonly kind = "d1" as const;
  private db: D1Database;
  constructor(db: D1Database) {
    this.db = db;
  }
  async since(vault: string, cursor: number, limit: number) {
    const res = await this.db
      .prepare("SELECT doc_id, ciphertext, updated_at, deleted, stored_at FROM doc_records WHERE vault_id = ? AND stored_at > ? ORDER BY stored_at LIMIT ?")
      .bind(vault, cursor, limit)
      .all<DocRow>();
    return res.results;
  }
  async count(vault: string) {
    const row = await this.db.prepare("SELECT COUNT(*) AS n FROM doc_records WHERE vault_id = ?").bind(vault).first<{ n: number }>();
    return row?.n ?? 0;
  }
  async upsert(vault: string, r: DocRow) {
    await this.db
      .prepare(
        `INSERT INTO doc_records (vault_id, doc_id, ciphertext, updated_at, deleted, stored_at) VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT (vault_id, doc_id) DO UPDATE SET ciphertext = excluded.ciphertext, updated_at = excluded.updated_at,
           deleted = excluded.deleted, stored_at = excluded.stored_at
         WHERE excluded.updated_at >= doc_records.updated_at`,
      )
      .bind(vault, r.doc_id, r.ciphertext, r.updated_at, r.deleted, r.stored_at)
      .run();
  }
  async hit(ipHash: string, bucket: string, window: number) {
    const row = await this.db
      .prepare(
        `INSERT INTO rate_limits (ip_hash, bucket, window, count) VALUES (?, ?, ?, 1)
         ON CONFLICT (ip_hash, bucket, window) DO UPDATE SET count = count + 1 RETURNING count`,
      )
      .bind(ipHash, bucket, window)
      .first<{ count: number }>();
    return row?.count ?? 1;
  }
}

/** Used when no D1 binding exists (e.g. `wrangler pages dev` without --d1). Lives only as long as the isolate. */
export class MemoryStore implements Store {
  readonly kind = "memory" as const;
  private rows = new Map<string, Map<string, DocRow>>();
  private rates = new Map<string, number>();
  async since(vault: string, cursor: number, limit: number) {
    return [...(this.rows.get(vault)?.values() ?? [])].filter((r) => r.stored_at > cursor).sort((a, b) => a.stored_at - b.stored_at).slice(0, limit);
  }
  async count(vault: string) {
    return this.rows.get(vault)?.size ?? 0;
  }
  async upsert(vault: string, r: DocRow) {
    const rows = this.rows.get(vault) ?? new Map<string, DocRow>();
    const cur = rows.get(r.doc_id);
    if (!cur || r.updated_at >= cur.updated_at) rows.set(r.doc_id, { ...r });
    this.rows.set(vault, rows);
  }
  async hit(ipHash: string, bucket: string, window: number) {
    const k = `${ipHash}:${bucket}:${window}`;
    const n = (this.rates.get(k) ?? 0) + 1;
    this.rates.set(k, n);
    return n;
  }
}

const memory = new MemoryStore();
export function storeFor(db: D1Database | undefined): Store {
  return db ? new D1Store(db) : memory;
}

export function json(body: unknown, status = 200, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff", ...extra },
  });
}

async function sha256Hex(text: string): Promise<string> {
  const d = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
  return [...d].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export interface ClientInfo {
  ip: string;
  salt?: string;
  limitPerHour: number;
  now?: number;
}

async function rateLimited(store: Store, c: ClientInfo): Promise<Response | null> {
  const ipHash = (await sha256Hex(`${c.salt ?? "snapdoc"}|${c.ip}`)).slice(0, 32);
  const count = await store.hit(ipHash, "docs", Math.floor((c.now ?? Date.now()) / 3_600_000));
  return count > c.limitPerHour ? json({ error: "Too many requests from this network this hour. Try again later." }, 429, { "retry-after": "3600" }) : null;
}

export const PAGE = 200;
export const MAX_ITEMS_PER_PUSH = 10;
export const MAX_ITEMS_PER_VAULT = 5000;
const DOC_ID = /^[A-Za-z0-9_-]{8,64}$/;
let lastStamp = 0;

/** GET /api/docs?vault=<64 hex>&cursor=<n> — encrypted records stored after `cursor`, oldest first. */
export async function handlePull(url: URL, store: Store, client: ClientInfo): Promise<Response> {
  const vault = url.searchParams.get("vault") ?? "";
  const since = Number(url.searchParams.get("cursor") ?? "0");
  if (!VAULT_ID.test(vault)) return json({ error: "Malformed vault id" }, 400);
  if (!Number.isFinite(since) || since < 0) return json({ error: "Bad cursor" }, 400);
  const limited = await rateLimited(store, client);
  if (limited) return limited;
  const rows = await store.since(vault, since, PAGE);
  return json({
    items: rows.map((r) => ({ id: r.doc_id, ciphertext: r.ciphertext, updatedAt: r.updated_at, deleted: r.deleted === 1 })),
    cursor: rows.length ? rows[rows.length - 1].stored_at : since,
    more: rows.length === PAGE,
    store: store.kind,
  });
}

/** POST /api/docs — body { vault, items: [{ id, ciphertext, updatedAt, deleted? }] }. The server never sees plaintext. */
export async function handlePush(request: Request, store: Store, client: ClientInfo): Promise<Response> {
  const maxBytes = MAX_ITEMS_PER_PUSH * (MAX_CIPHERTEXT + 256) + 1024;
  if (Number(request.headers.get("content-length") ?? "0") > maxBytes) return json({ error: "Body too large" }, 413);
  if (!(request.headers.get("content-type") ?? "").includes("application/json")) return json({ error: "Expected application/json" }, 415);
  const text = await request.text();
  if (text.length > maxBytes) return json({ error: "Body too large" }, 413);
  let body: Record<string, unknown>;
  try {
    const parsed = JSON.parse(text) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error();
    body = parsed as Record<string, unknown>;
  } catch {
    return json({ error: "Invalid JSON" }, 400);
  }
  const { vault, items } = body;
  if (typeof vault !== "string" || !VAULT_ID.test(vault)) return json({ error: "Malformed vault id" }, 400);
  if (!Array.isArray(items) || items.length === 0 || items.length > MAX_ITEMS_PER_PUSH) return json({ error: `Send 1–${MAX_ITEMS_PER_PUSH} items` }, 400);
  const now = client.now ?? Date.now();
  const rows: DocRow[] = [];
  let stamp = Math.max(now * 1000, lastStamp + 1);
  for (const it of items as Record<string, unknown>[]) {
    const id = it?.id;
    const ciphertext = it?.ciphertext;
    const updatedAt = Number(it?.updatedAt);
    const deleted = it?.deleted === true;
    if (typeof id !== "string" || !DOC_ID.test(id)) return json({ error: "Malformed document id" }, 400);
    if (typeof ciphertext !== "string" || !/^[A-Za-z0-9_-]*$/.test(ciphertext) || ciphertext.length > MAX_CIPHERTEXT) return json({ error: "Bad ciphertext" }, 400);
    if (!deleted && ciphertext.length < 20) return json({ error: "Bad ciphertext" }, 400);
    if (!Number.isFinite(updatedAt) || updatedAt <= 0 || updatedAt > now + 5 * 60_000) return json({ error: "Bad updatedAt" }, 400);
    rows.push({ doc_id: id, ciphertext: deleted ? "" : ciphertext, updated_at: Math.floor(updatedAt), deleted: deleted ? 1 : 0, stored_at: stamp++ });
  }
  lastStamp = stamp;
  const limited = await rateLimited(store, client);
  if (limited) return limited;
  if ((await store.count(vault)) + rows.length > MAX_ITEMS_PER_VAULT) return json({ error: "This sync vault is full" }, 507);
  for (const r of rows) await store.upsert(vault, r);
  return json({ ok: true, stored: rows.length, store: store.kind });
}
