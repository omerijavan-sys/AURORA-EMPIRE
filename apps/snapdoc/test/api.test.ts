import assert from "node:assert/strict";
import { test } from "node:test";
import { MemoryStore, handlePull, handlePush } from "../functions/_lib/api.ts";

const VAULT = "b".repeat(64);
const client = (ip = "1.2.3.4", limitPerHour = 600) => ({ ip, limitPerHour, now: Date.UTC(2026, 11, 10) });
const post = (body: unknown) => new Request("https://x/api/docs", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
const item = (id: string, updatedAt: number, ciphertext = "c".repeat(40), deleted = false) => ({ id, ciphertext, updatedAt, deleted });

test("push, pull by cursor, last write wins, tombstones", async () => {
  const store = new MemoryStore();
  const push = (items: unknown[]) => handlePush(post({ vault: VAULT, items }), store, client());
  const pull = async (cursor = 0) =>
    (await (await handlePull(new URL(`https://x/api/docs?vault=${VAULT}&cursor=${cursor}`), store, client())).json()) as {
      items: { id: string; ciphertext: string; updatedAt: number; deleted: boolean }[];
      cursor: number;
    };

  assert.equal((await push([item("d_receipt01", 100), item("d_lease0001", 200)])).status, 200);
  const first = await pull();
  assert.deepEqual(first.items.map((i) => i.id), ["d_receipt01", "d_lease0001"]);
  assert.equal((await pull(first.cursor)).items.length, 0);

  await push([item("d_receipt01", 50, "o".repeat(40))]); // older: ignored
  await push([item("d_lease0001", 300, "n".repeat(40))]);
  const second = await pull(first.cursor);
  assert.deepEqual(second.items.map((i) => [i.id, i.ciphertext[0]]), [["d_lease0001", "n"]]);
  await push([item("d_receipt01", 400, "", true)]);
  const third = await pull(second.cursor);
  assert.deepEqual(third.items.map((i) => [i.id, i.deleted, i.ciphertext]), [["d_receipt01", true, ""]]);
});

test("rejects bad input, oversize records and floods", async () => {
  const store = new MemoryStore();
  const push = (body: unknown, c = client()) => handlePush(post(body), store, c);
  assert.equal((await push({ vault: "nope", items: [item("d_receipt01", 1)] })).status, 400);
  assert.equal((await push({ vault: VAULT, items: [] })).status, 400);
  assert.equal((await push({ vault: VAULT, items: [item("bad id!", 1)] })).status, 400);
  assert.equal((await push({ vault: VAULT, items: [item("d_receipt01", 1, "short")] })).status, 400);
  assert.equal((await push({ vault: VAULT, items: [item("d_receipt01", Date.UTC(2027, 0, 1))] })).status, 400);
  // An image smuggled in as a record is far over the 96 KB cap.
  assert.equal((await push({ vault: VAULT, items: [item("d_receipt01", 1, "A".repeat(200_000))] })).status, 400);
  assert.equal((await push({ vault: VAULT, items: [item("d_receipt01", 1, "A".repeat(1_200_000))] })).status, 413);
  const text = new Request("https://x/api/docs", { method: "POST", headers: { "content-type": "text/plain" }, body: "{}" });
  assert.equal((await handlePush(text, store, client())).status, 415);
  const statuses = [];
  for (let i = 0; i < 3; i++) statuses.push((await push({ vault: VAULT, items: [item(`d_flood000${i}`, 1)] }, client("9.9.9.9", 2))).status);
  assert.deepEqual(statuses, [200, 200, 429]);
  assert.equal((await handlePull(new URL("https://x/api/docs?vault=zz"), store, client())).status, 400);
});

test("CORS: only the AURORA EMPIRE site copies may call cross-origin", async () => {
  const { preflight, withCors } = await import("../functions/_lib/cors.ts");
  const req = (origin: string) => new Request("https://snapdoc.pages.dev/api/docs", { method: "OPTIONS", headers: { origin } });
  assert.equal(preflight(req("https://auroraprime.co.ke"), {}).status, 204);
  assert.equal(preflight(req("https://evil.example"), {}).status, 403);
  assert.equal(preflight(req("https://my.copy"), { ALLOWED_ORIGINS: "https://my.copy" }).status, 204);
  const ok = await withCors(req("https://aurora-empire.vercel.app"), {}, new Response("{}"));
  assert.equal(ok.headers.get("access-control-allow-origin"), "https://aurora-empire.vercel.app");
  const no = await withCors(req("https://evil.example"), {}, new Response("{}"));
  assert.equal(no.headers.get("access-control-allow-origin"), null);
});
