// Server logic for the optional cloud features, shared by the Cloudflare Pages Functions and the Node tests.
// No Cloudflare APIs here: storage goes through the Store interface (D1 in production, in-memory without a binding).
//
//   /api/notes   text-only study notes published with "Share Notes" (never audio)
//   /api/sync    end-to-end encrypted note summaries (opaque ciphertext keyed by a hashed sync code)

import { MAX_PACKED, NOTE_ID, newNoteId, toBase64Url, unpackNotes } from "../../src/lib/share/codec.ts";
import { MAX_CIPHERTEXT, VAULT_ID } from "../../src/lib/sync/crypto.ts";
import type { D1Database } from "./types.ts";

export interface NoteRow {
  id: string;
  title: string;
  data: string;
  bytes: number;
  delete_hash: string;
  views: number;
  created_at: string;
}

export interface SyncRow {
  item_id: string;
  ciphertext: string;
  updated_at: number;
  deleted: number;
  /** Server clock (ms) when the row was last written; pull cursors use this, so device clock skew can't hide rows. */
  stored_at: number;
}

export interface Store {
  readonly kind: "d1" | "memory";
  insertNote(row: Omit<NoteRow, "views" | "created_at">): Promise<void>;
  viewNote(id: string): Promise<NoteRow | null>;
  noteDeleteHash(id: string): Promise<string | null>;
  deleteNote(id: string): Promise<void>;
  /** Rows stored after `cursor` (server time), oldest first. */
  syncSince(vault: string, cursor: number, limit: number): Promise<SyncRow[]>;
  syncCount(vault: string): Promise<number>;
  /** Last write wins: keeps the stored row when it is newer than the incoming one. */
  syncUpsert(vault: string, row: SyncRow): Promise<void>;
  /** Adds one to this client's counter for the bucket and window, and returns the new count. */
  hit(ipHash: string, bucket: string, window: number): Promise<number>;
}

// ---------- stores ----------

export class D1Store implements Store {
  readonly kind = "d1" as const;
  private db: D1Database;
  constructor(db: D1Database) {
    this.db = db;
  }
  async insertNote(r: Omit<NoteRow, "views" | "created_at">) {
    await this.db
      .prepare("INSERT INTO shared_notes (id, title, data, bytes, delete_hash) VALUES (?, ?, ?, ?, ?)")
      .bind(r.id, r.title, r.data, r.bytes, r.delete_hash)
      .run();
  }
  viewNote(id: string) {
    return this.db.prepare("UPDATE shared_notes SET views = views + 1 WHERE id = ? RETURNING *").bind(id).first<NoteRow>();
  }
  async noteDeleteHash(id: string) {
    const row = await this.db.prepare("SELECT delete_hash FROM shared_notes WHERE id = ?").bind(id).first<{ delete_hash: string }>();
    return row?.delete_hash ?? null;
  }
  async deleteNote(id: string) {
    await this.db.prepare("DELETE FROM shared_notes WHERE id = ?").bind(id).run();
  }
  async syncSince(vault: string, cursor: number, limit: number) {
    const res = await this.db
      .prepare("SELECT item_id, ciphertext, updated_at, deleted, stored_at FROM sync_items WHERE vault_id = ? AND stored_at > ? ORDER BY stored_at LIMIT ?")
      .bind(vault, cursor, limit)
      .all<SyncRow>();
    return res.results;
  }
  async syncCount(vault: string) {
    const row = await this.db.prepare("SELECT COUNT(*) AS n FROM sync_items WHERE vault_id = ?").bind(vault).first<{ n: number }>();
    return row?.n ?? 0;
  }
  async syncUpsert(vault: string, r: SyncRow) {
    await this.db
      .prepare(
        `INSERT INTO sync_items (vault_id, item_id, ciphertext, updated_at, deleted, stored_at) VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT (vault_id, item_id) DO UPDATE SET ciphertext = excluded.ciphertext, updated_at = excluded.updated_at,
           deleted = excluded.deleted, stored_at = excluded.stored_at
         WHERE excluded.updated_at >= sync_items.updated_at`,
      )
      .bind(vault, r.item_id, r.ciphertext, r.updated_at, r.deleted, r.stored_at)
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
  private notes = new Map<string, NoteRow>();
  private sync = new Map<string, Map<string, SyncRow>>();
  private rates = new Map<string, number>();
  async insertNote(r: Omit<NoteRow, "views" | "created_at">) {
    if (this.notes.has(r.id)) throw new Error("UNIQUE constraint failed");
    this.notes.set(r.id, { ...r, views: 0, created_at: new Date().toISOString() });
  }
  async viewNote(id: string) {
    const r = this.notes.get(id);
    if (!r) return null;
    r.views += 1;
    return { ...r };
  }
  async noteDeleteHash(id: string) {
    return this.notes.get(id)?.delete_hash ?? null;
  }
  async deleteNote(id: string) {
    this.notes.delete(id);
  }
  async syncSince(vault: string, cursor: number, limit: number) {
    return [...(this.sync.get(vault)?.values() ?? [])].filter((r) => r.stored_at > cursor).sort((a, b) => a.stored_at - b.stored_at).slice(0, limit);
  }
  async syncCount(vault: string) {
    return this.sync.get(vault)?.size ?? 0;
  }
  async syncUpsert(vault: string, r: SyncRow) {
    const rows = this.sync.get(vault) ?? new Map<string, SyncRow>();
    const cur = rows.get(r.item_id);
    if (!cur || r.updated_at >= cur.updated_at) rows.set(r.item_id, { ...r });
    this.sync.set(vault, rows);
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

// ---------- HTTP helpers ----------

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

async function rateLimited(store: Store, bucket: string, c: ClientInfo): Promise<Response | null> {
  const ipHash = (await sha256Hex(`${c.salt ?? "echovault"}|${c.ip}`)).slice(0, 32);
  const count = await store.hit(ipHash, bucket, Math.floor((c.now ?? Date.now()) / 3_600_000));
  return count > c.limitPerHour ? json({ error: "Too many requests from this network this hour. Try again later." }, 429, { "retry-after": "3600" }) : null;
}

async function readJson(request: Request, maxBytes: number): Promise<{ ok: true; body: Record<string, unknown> } | { ok: false; res: Response }> {
  if (Number(request.headers.get("content-length") ?? "0") > maxBytes) return { ok: false, res: json({ error: "Body too large" }, 413) };
  if (!(request.headers.get("content-type") ?? "").includes("application/json")) return { ok: false, res: json({ error: "Expected application/json" }, 415) };
  const text = await request.text();
  if (text.length > maxBytes) return { ok: false, res: json({ error: "Body too large" }, 413) };
  try {
    const body = JSON.parse(text) as unknown;
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error();
    return { ok: true, body: body as Record<string, unknown> };
  } catch {
    return { ok: false, res: json({ error: "Invalid JSON" }, 400) };
  }
}

// ---------- /api/notes ----------

/** POST /api/notes — body { data: <gzip+base64url SharedNotes> }. Validated by decompressing and parsing it here. */
export async function handleShare(request: Request, store: Store, client: ClientInfo): Promise<Response> {
  const read = await readJson(request, MAX_PACKED + 1024);
  if (!read.ok) return read.res;
  const limited = await rateLimited(store, "share", client);
  if (limited) return limited;

  const data = read.body.data;
  if (typeof data !== "string") return json({ error: "Missing data" }, 400);
  let title: string;
  try {
    title = (await unpackNotes(data)).title;
  } catch (err) {
    return json({ error: `Invalid notes: ${(err as Error).message}` }, 400);
  }

  const deleteToken = toBase64Url(crypto.getRandomValues(new Uint8Array(24)));
  const delete_hash = await sha256Hex(deleteToken);
  for (let attempt = 0; attempt < 3; attempt++) {
    const id = newNoteId();
    try {
      await store.insertNote({ id, title, data, bytes: data.length, delete_hash });
      return json({ id, deleteToken, store: store.kind }, 201);
    } catch {
      // ID collision (≈1 in 10^15): try another.
    }
  }
  return json({ error: "Could not store the notes" }, 500);
}

/** GET /api/notes/:id — the public study page reads this; counts one view. */
export async function handleGetNote(id: string, store: Store): Promise<Response> {
  const clean = id.trim().toUpperCase();
  if (!NOTE_ID.test(clean)) return json({ error: "Malformed note ID" }, 400);
  const row = await store.viewNote(clean);
  if (!row) return json({ error: "These notes were not found. They may have been unshared." }, 404);
  return json({ id: row.id, data: row.data, views: row.views, createdAt: row.created_at, store: store.kind });
}

/** DELETE /api/notes/:id with "Authorization: Bearer <deleteToken>" — unpublish. */
export async function handleDeleteNote(id: string, request: Request, store: Store): Promise<Response> {
  const clean = id.trim().toUpperCase();
  if (!NOTE_ID.test(clean)) return json({ error: "Malformed note ID" }, 400);
  const token = (request.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  const stored = await store.noteDeleteHash(clean);
  if (!stored) return json({ ok: true, existed: false });
  if (!token || (await sha256Hex(token)) !== stored) return json({ error: "Only the device that shared these notes can unshare them" }, 403);
  await store.deleteNote(clean);
  return json({ ok: true, existed: true });
}

// ---------- /api/sync ----------

export const SYNC_PAGE = 200;
let lastStamp = 0;
export const SYNC_MAX_ITEMS_PER_PUSH = 10;
export const SYNC_MAX_ITEMS_PER_VAULT = 2000;
const ITEM_ID = /^[A-Za-z0-9_-]{8,64}$/;

/** GET /api/sync?vault=<64 hex>&cursor=<n> — encrypted rows stored after `cursor`, oldest first. Pass back `cursor`. */
export async function handleSyncPull(url: URL, store: Store, client: ClientInfo): Promise<Response> {
  const vault = url.searchParams.get("vault") ?? "";
  const since = Number(url.searchParams.get("cursor") ?? "0");
  if (!VAULT_ID.test(vault)) return json({ error: "Malformed vault id" }, 400);
  if (!Number.isFinite(since) || since < 0) return json({ error: "Bad cursor" }, 400);
  const limited = await rateLimited(store, "sync", client);
  if (limited) return limited;
  const rows = await store.syncSince(vault, since, SYNC_PAGE);
  return json({
    items: rows.map((r) => ({ id: r.item_id, ciphertext: r.ciphertext, updatedAt: r.updated_at, deleted: r.deleted === 1 })),
    cursor: rows.length ? rows[rows.length - 1].stored_at : since,
    more: rows.length === SYNC_PAGE,
    store: store.kind,
  });
}

/** POST /api/sync — body { vault, items: [{ id, ciphertext, updatedAt, deleted? }] }. The server never sees plaintext. */
export async function handleSyncPush(request: Request, store: Store, client: ClientInfo): Promise<Response> {
  const read = await readJson(request, SYNC_MAX_ITEMS_PER_PUSH * (MAX_CIPHERTEXT + 256) + 1024);
  if (!read.ok) return read.res;
  const { vault, items } = read.body;
  if (typeof vault !== "string" || !VAULT_ID.test(vault)) return json({ error: "Malformed vault id" }, 400);
  if (!Array.isArray(items) || items.length === 0 || items.length > SYNC_MAX_ITEMS_PER_PUSH) return json({ error: `Send 1–${SYNC_MAX_ITEMS_PER_PUSH} items` }, 400);
  const now = client.now ?? Date.now();
  const rows: SyncRow[] = [];
  // Distinct, increasing stored_at values keep the pull cursor exact even for rows written in the same millisecond.
  let stamp = Math.max(now * 1000, lastStamp + 1);
  for (const it of items as Record<string, unknown>[]) {
    const id = it?.id;
    const ciphertext = it?.ciphertext;
    const updatedAt = Number(it?.updatedAt);
    const deleted = it?.deleted === true;
    if (typeof id !== "string" || !ITEM_ID.test(id)) return json({ error: "Malformed item id" }, 400);
    if (typeof ciphertext !== "string" || !/^[A-Za-z0-9_-]*$/.test(ciphertext) || ciphertext.length > MAX_CIPHERTEXT) return json({ error: "Bad ciphertext" }, 400);
    if (!deleted && ciphertext.length < 20) return json({ error: "Bad ciphertext" }, 400);
    if (!Number.isFinite(updatedAt) || updatedAt <= 0 || updatedAt > now + 5 * 60_000) return json({ error: "Bad updatedAt" }, 400);
    rows.push({ item_id: id, ciphertext: deleted ? "" : ciphertext, updated_at: Math.floor(updatedAt), deleted: deleted ? 1 : 0, stored_at: stamp++ });
  }
  lastStamp = stamp;
  const limited = await rateLimited(store, "sync", client);
  if (limited) return limited;
  if ((await store.syncCount(vault)) + rows.length > SYNC_MAX_ITEMS_PER_VAULT) return json({ error: "This sync vault is full" }, 507);
  for (const r of rows) await store.syncUpsert(vault, r);
  return json({ ok: true, stored: rows.length, store: store.kind });
}
