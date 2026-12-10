import assert from "node:assert/strict";
import { test } from "node:test";
import { MemoryStore, handleDeleteNote, handleGetNote, handleShare, handleSyncPull, handleSyncPush } from "../functions/_lib/api.ts";
import { buildStudyNotes } from "../src/lib/notes/extract.ts";
import { buildSharedNotes, packNotes, unpackNotes } from "../src/lib/share/codec.ts";
import { LECTURE } from "./fixtures.ts";

const client = (ip = "1.2.3.4", limitPerHour = 20) => ({ ip, limitPerHour, now: Date.UTC(2026, 11, 10) });
const post = (body: unknown, url = "https://x/api/notes") =>
  new Request(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

async function packed() {
  return packNotes(buildSharedNotes({ title: "Neural nets", createdAt: Date.now(), durationSec: 84, segments: LECTURE, notes: buildStudyNotes(LECTURE) }));
}

test("share → read → unshare", async () => {
  const store = new MemoryStore();
  const res = await handleShare(post({ data: await packed() }), store, client());
  assert.equal(res.status, 201);
  const { id, deleteToken } = (await res.json()) as { id: string; deleteToken: string };
  assert.match(id, /^EV-/);

  const got = await handleGetNote(id.toLowerCase(), store);
  assert.equal(got.status, 200);
  const body = (await got.json()) as { data: string; views: number };
  assert.equal(body.views, 1);
  assert.equal((await unpackNotes(body.data)).title, "Neural nets");

  const del = (token: string) => new Request(`https://x/api/notes/${id}`, { method: "DELETE", headers: { authorization: `Bearer ${token}` } });
  assert.equal((await handleDeleteNote(id, del("wrong"), store)).status, 403);
  assert.equal((await handleDeleteNote(id, del(deleteToken), store)).status, 200);
  assert.equal((await handleGetNote(id, store)).status, 404);
});

test("share rejects junk, non-JSON and floods", async () => {
  const store = new MemoryStore();
  assert.equal((await handleShare(post({ data: "not-gzip" }), store, client())).status, 400);
  assert.equal((await handleShare(post({}), store, client())).status, 400);
  const text = new Request("https://x/api/notes", { method: "POST", headers: { "content-type": "text/plain" }, body: "hi" });
  assert.equal((await handleShare(text, store, client())).status, 415);
  const data = await packed();
  const statuses = [];
  for (let i = 0; i < 4; i++) statuses.push((await handleShare(post({ data }), store, client("9.9.9.9", 2))).status);
  assert.deepEqual(statuses, [201, 201, 429, 429]);
  assert.equal((await handleGetNote("nope", store)).status, 400);
});

const VAULT = "a".repeat(64);
const item = (id: string, updatedAt: number, ciphertext = "c".repeat(40), deleted = false) => ({ id, ciphertext, updatedAt, deleted });

test("sync: push, pull by cursor, last write wins, tombstones", async () => {
  const store = new MemoryStore();
  const push = (items: unknown[]) => handleSyncPush(post({ vault: VAULT, items }, "https://x/api/sync"), store, client("5.5.5.5", 600));
  const pull = async (cursor = 0) =>
    (await (await handleSyncPull(new URL(`https://x/api/sync?vault=${VAULT}&cursor=${cursor}`), store, client("5.5.5.5", 600))).json()) as {
      items: { id: string; ciphertext: string; updatedAt: number; deleted: boolean }[];
      cursor: number;
    };

  assert.equal((await push([item("session-1", 100), item("session-2", 200)])).status, 200);
  const first = await pull();
  assert.deepEqual(first.items.map((i) => i.id), ["session-1", "session-2"]);
  assert.equal((await pull(first.cursor)).items.length, 0);

  await push([item("session-1", 50, "o".repeat(40))]); // older edit loses
  assert.equal((await pull()).items.find((i) => i.id === "session-1")?.ciphertext, "c".repeat(40));

  await push([item("session-2", 300, "", true)]);
  const after = await pull(first.cursor);
  assert.deepEqual(after.items, [{ id: "session-2", ciphertext: "", updatedAt: 300, deleted: true }]);
});

test("sync: validation", async () => {
  const store = new MemoryStore();
  const push = (body: unknown) => handleSyncPush(post(body, "https://x/api/sync"), store, client());
  assert.equal((await push({ vault: "short", items: [item("session-1", 1)] })).status, 400);
  assert.equal((await push({ vault: VAULT, items: [] })).status, 400);
  assert.equal((await push({ vault: VAULT, items: [item("bad id!", 1)] })).status, 400);
  assert.equal((await push({ vault: VAULT, items: [item("session-1", 1, "not base64!!")] })).status, 400);
  assert.equal((await push({ vault: VAULT, items: [item("session-1", Date.UTC(2030, 0, 1))] })).status, 400);
  assert.equal((await push({ vault: VAULT, items: Array.from({ length: 11 }, (_, i) => item(`session-${i}x`, 1)) })).status, 400);
  assert.equal((await handleSyncPull(new URL("https://x/api/sync?vault=zz"), store, client())).status, 400);
});
