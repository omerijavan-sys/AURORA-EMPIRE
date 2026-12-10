import assert from "node:assert/strict";
import { test } from "node:test";
import { MAX_BODY, MemoryStore, handleDelete, handleGet, handlePublish } from "../functions/_lib/api.ts";
import { MAX_SNAPSHOT_BYTES, parseSnapshot, snapshotOf } from "../src/lib/project/snapshot.ts";
import { reactGlass } from "../src/lib/templates/react-glass.ts";

const client = (ip = "1.2.3.4", limitPerHour = 20) => ({ ip, limitPerHour, now: Date.UTC(2026, 11, 10) });
const post = (body: unknown) =>
  new Request("https://x/api/sandboxes", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
const snap = () => snapshotOf({ title: "Glass", runtime: "web", files: reactGlass.files });

test("publish → read → unpublish", async () => {
  const store = new MemoryStore();
  const res = await handlePublish(post({ snapshot: snap() }), store, client());
  assert.equal(res.status, 201);
  const { id, deleteToken } = (await res.json()) as { id: string; deleteToken: string };
  assert.match(id, /^[A-Za-z0-9]{8}$/);

  const got = await handleGet(id, store);
  assert.equal(got.status, 200);
  const body = (await got.json()) as { data: string; views: number; runtime: string };
  assert.equal(body.views, 1);
  assert.equal(body.runtime, "web");
  assert.deepEqual(parseSnapshot(JSON.parse(body.data)), snap());

  const del = (token: string) => new Request(`https://x/api/sandboxes/${id}`, { method: "DELETE", headers: { authorization: `Bearer ${token}` } });
  assert.equal((await handleDelete(id, del("wrong"), store)).status, 403);
  assert.equal((await handleDelete(id, new Request("https://x", { method: "DELETE" }), store)).status, 403);
  assert.equal((await handleDelete(id, del(deleteToken), store)).status, 200);
  assert.equal((await handleGet(id, store)).status, 404);
});

test("the 16 KB cap holds for the canonical snapshot and for the raw body", async () => {
  const store = new MemoryStore();
  const big = snapshotOf({ title: "big", runtime: "web", files: [{ path: "index.html", content: "x".repeat(MAX_SNAPSHOT_BYTES) }] });
  assert.equal((await handlePublish(post({ snapshot: big }), store, client())).status, 413);

  // Just under the cap is fine.
  const base = JSON.stringify(snapshotOf({ title: "ok", runtime: "web", files: [{ path: "index.html", content: "" }] })).length;
  const fits = snapshotOf({ title: "ok", runtime: "web", files: [{ path: "index.html", content: "y".repeat(MAX_SNAPSHOT_BYTES - base) }] });
  assert.equal((await handlePublish(post({ snapshot: fits }), store, client())).status, 201);

  // Multi-byte characters count as bytes, not characters.
  const emoji = snapshotOf({ title: "e", runtime: "web", files: [{ path: "a.js", content: "🔥".repeat(MAX_SNAPSHOT_BYTES / 4) }] });
  assert.equal((await handlePublish(post({ snapshot: emoji }), store, client())).status, 413);

  // A body that lies about its length (or streams without one) is cut off at MAX_BODY.
  const stream = new ReadableStream({
    start(c) {
      for (let i = 0; i < 10; i++) c.enqueue(new TextEncoder().encode("z".repeat(MAX_BODY / 4)));
      c.close();
    },
  });
  const chunked = new Request("https://x/api/sandboxes", { method: "POST", headers: { "content-type": "application/json" }, body: stream, duplex: "half" } as RequestInit);
  assert.equal((await handlePublish(chunked, store, client())).status, 413);
  const declared = new Request("https://x/api/sandboxes", {
    method: "POST",
    headers: { "content-type": "application/json", "content-length": String(MAX_BODY + 1) },
    body: "{}",
  });
  assert.equal((await handlePublish(declared, store, client())).status, 413);
});

test("publish rejects junk without spending the rate limit, then limits floods", async () => {
  const store = new MemoryStore();
  assert.equal((await handlePublish(post({}), store, client())).status, 400);
  assert.equal((await handlePublish(post({ snapshot: { ...snap(), runtime: "php" } }), store, client())).status, 400);
  const text = new Request("https://x/api/sandboxes", { method: "POST", headers: { "content-type": "text/plain" }, body: "hi" });
  assert.equal((await handlePublish(text, store, client())).status, 415);
  const broken = new Request("https://x/api/sandboxes", { method: "POST", headers: { "content-type": "application/json" }, body: "{" });
  assert.equal((await handlePublish(broken, store, client())).status, 400);

  for (let i = 0; i < 3; i++) assert.equal((await handlePublish(post({ snapshot: snap() }), store, client("9.9.9.9", 3))).status, 201);
  const limited = await handlePublish(post({ snapshot: snap() }), store, client("9.9.9.9", 3));
  assert.equal(limited.status, 429);
  assert.equal(limited.headers.get("retry-after"), "3600");
  // Another network is unaffected.
  assert.equal((await handlePublish(post({ snapshot: snap() }), store, client("8.8.8.8", 3))).status, 201);
});

test("get and delete validate the id", async () => {
  const store = new MemoryStore();
  assert.equal((await handleGet("../../etc", store)).status, 400);
  assert.equal((await handleGet("abcdefgh", store)).status, 404);
  assert.equal((await handleDelete("x", new Request("https://x", { method: "DELETE" }), store)).status, 400);
});
