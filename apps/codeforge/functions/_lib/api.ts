// Server logic for the publishing ledger, shared by the Cloudflare Pages Functions and the Node tests.
// No Cloudflare APIs here: storage goes through the Store interface (D1 in production, in-memory without a binding).
//
//   POST   /api/sandboxes       publish a snapshot (<= 16 KB canonical JSON), rate limited per IP
//   GET    /api/sandboxes/:id   read a published snapshot (counts a view)
//   DELETE /api/sandboxes/:id   unpublish with the delete token returned at publish time
//
// The server never runs or renders the code it stores. Published code runs only in the viewer's browser, inside a
// sandboxed iframe without allow-same-origin.

import { MAX_SNAPSHOT_BYTES, SANDBOX_ID, newSandboxId, parseSnapshot, serializeSnapshot, toBase64Url, utf8Bytes } from "../../src/lib/project/snapshot.ts";
import type { D1Database } from "./types.ts";

export interface SandboxRow {
  id: string;
  title: string;
  runtime: string;
  data: string;
  bytes: number;
  delete_hash: string;
  views: number;
  created_at: string;
}

export interface Store {
  readonly kind: "d1" | "memory";
  insert(row: Omit<SandboxRow, "views" | "created_at">): Promise<void>;
  view(id: string): Promise<SandboxRow | null>;
  deleteHash(id: string): Promise<string | null>;
  remove(id: string): Promise<void>;
  /** Adds one to this client's counter for the bucket and window, and returns the new count. */
  hit(ipHash: string, bucket: string, window: number): Promise<number>;
}

export class D1Store implements Store {
  readonly kind = "d1" as const;
  private db: D1Database;
  constructor(db: D1Database) {
    this.db = db;
  }
  async insert(r: Omit<SandboxRow, "views" | "created_at">) {
    await this.db
      .prepare("INSERT INTO sandboxes (id, title, runtime, data, bytes, delete_hash) VALUES (?, ?, ?, ?, ?, ?)")
      .bind(r.id, r.title, r.runtime, r.data, r.bytes, r.delete_hash)
      .run();
  }
  view(id: string) {
    return this.db.prepare("UPDATE sandboxes SET views = views + 1 WHERE id = ? RETURNING *").bind(id).first<SandboxRow>();
  }
  async deleteHash(id: string) {
    const row = await this.db.prepare("SELECT delete_hash FROM sandboxes WHERE id = ?").bind(id).first<{ delete_hash: string }>();
    return row?.delete_hash ?? null;
  }
  async remove(id: string) {
    await this.db.prepare("DELETE FROM sandboxes WHERE id = ?").bind(id).run();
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
  private rows = new Map<string, SandboxRow>();
  private rates = new Map<string, number>();
  async insert(r: Omit<SandboxRow, "views" | "created_at">) {
    if (this.rows.has(r.id)) throw new Error("UNIQUE constraint failed");
    this.rows.set(r.id, { ...r, views: 0, created_at: new Date().toISOString() });
  }
  async view(id: string) {
    const r = this.rows.get(id);
    if (!r) return null;
    r.views += 1;
    return { ...r };
  }
  async deleteHash(id: string) {
    return this.rows.get(id)?.delete_hash ?? null;
  }
  async remove(id: string) {
    this.rows.delete(id);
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
  const ipHash = (await sha256Hex(`${c.salt ?? "codeforge"}|${c.ip}`)).slice(0, 32);
  const count = await store.hit(ipHash, bucket, Math.floor((c.now ?? Date.now()) / 3_600_000));
  return count > c.limitPerHour ? json({ error: "Too many apps published from this network this hour. Try again later." }, 429, { "retry-after": "3600" }) : null;
}

/** Request bodies may carry a little JSON overhead around the 16 KB snapshot, never more. */
export const MAX_BODY = MAX_SNAPSHOT_BYTES + 2048;

async function readJson(request: Request): Promise<{ ok: true; body: Record<string, unknown> } | { ok: false; res: Response }> {
  if (Number(request.headers.get("content-length") ?? "0") > MAX_BODY) return { ok: false, res: tooLarge() };
  if (!(request.headers.get("content-type") ?? "").includes("application/json")) return { ok: false, res: json({ error: "Expected application/json" }, 415) };
  // Read at most MAX_BODY bytes even when content-length lies or is missing (chunked uploads).
  const reader = request.body?.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  if (reader) {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BODY) {
        await reader.cancel().catch(() => {});
        return { ok: false, res: tooLarge() };
      }
      chunks.push(value);
    }
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) {
    all.set(c, at);
    at += c.byteLength;
  }
  try {
    const body = JSON.parse(new TextDecoder().decode(all)) as unknown;
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error();
    return { ok: true, body: body as Record<string, unknown> };
  } catch {
    return { ok: false, res: json({ error: "Invalid JSON" }, 400) };
  }
}

function tooLarge() {
  return json({ error: `Published apps are limited to ${MAX_SNAPSHOT_BYTES / 1024} KB. Share it as a link instead.` }, 413);
}

// ---------- /api/sandboxes ----------

export async function handlePublish(request: Request, store: Store, client: ClientInfo): Promise<Response> {
  const read = await readJson(request);
  if (!read.ok) return read.res;

  let data: string;
  let snapshot;
  try {
    snapshot = parseSnapshot(read.body.snapshot);
    data = serializeSnapshot(snapshot);
  } catch (err) {
    return json({ error: `Invalid snapshot: ${(err as Error).message}` }, 400);
  }
  const bytes = utf8Bytes(data);
  if (bytes > MAX_SNAPSHOT_BYTES) return tooLarge();

  // Count only well-formed publishes, so a broken client can't burn the user's hourly budget.
  const limited = await rateLimited(store, "publish", client);
  if (limited) return limited;

  const deleteToken = toBase64Url(crypto.getRandomValues(new Uint8Array(24)));
  const delete_hash = await sha256Hex(deleteToken);
  for (let attempt = 0; attempt < 4; attempt++) {
    const id = newSandboxId();
    try {
      await store.insert({ id, title: snapshot.title, runtime: snapshot.runtime, data, bytes, delete_hash });
      return json({ id, deleteToken, bytes, store: store.kind }, 201);
    } catch {
      // ID collision: try another.
    }
  }
  return json({ error: "Could not store the app" }, 500);
}

export async function handleGet(id: string, store: Store): Promise<Response> {
  if (!SANDBOX_ID.test(id)) return json({ error: "Malformed app ID" }, 400);
  const row = await store.view(id);
  if (!row) return json({ error: "This app was not found. It may have been unpublished." }, 404);
  return json({ id: row.id, title: row.title, runtime: row.runtime, data: row.data, views: row.views, createdAt: row.created_at, store: store.kind });
}

export async function handleDelete(id: string, request: Request, store: Store): Promise<Response> {
  if (!SANDBOX_ID.test(id)) return json({ error: "Malformed app ID" }, 400);
  const token = (request.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  const stored = await store.deleteHash(id);
  if (!stored) return json({ ok: true, existed: false });
  if (!token || (await sha256Hex(token)) !== stored) return json({ error: "Only the browser that published this app can unpublish it" }, 403);
  await store.remove(id);
  return json({ ok: true, existed: true });
}
