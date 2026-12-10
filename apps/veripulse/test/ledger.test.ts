// Ledger API tests: real schema.sql on SQLite (node:sqlite) behind a tiny D1-compatible adapter, plus the memory store.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { D1Store, MemoryStore, handleFindByHash, handleGet, handlePublish, type LedgerStore } from "../functions/_lib/ledger.ts";
import type { D1Database } from "../functions/_lib/types.ts";
import { createProof } from "../src/lib/crypto/index.ts";

function fakeD1(): D1Database {
  const db = new DatabaseSync(":memory:");
  db.exec(readFileSync(new URL("../schema.sql", import.meta.url), "utf8"));
  return {
    prepare(query: string) {
      let args: unknown[] = [];
      const stmt = {
        bind(...v: unknown[]) {
          args = v.map((x) => (x === undefined ? null : x));
          return stmt;
        },
        async first<T>() {
          return (db.prepare(query).get(...(args as never[])) as T) ?? null;
        },
        async run<T>() {
          db.prepare(query).run(...(args as never[]));
          return { results: [] as T[], success: true };
        },
        async all<T>() {
          return { results: db.prepare(query).all(...(args as never[])) as T[], success: true };
        },
      };
      return stmt;
    },
  };
}

const device = { userAgent: "Mozilla/5.0 (Linux; Android 14) Chrome/140 Mobile", language: "en", timeZone: "Africa/Nairobi", platform: "Android" };
const blob = (n = 1) => new Blob([new Uint8Array([1, 2, 3, n])], { type: "image/png" });
const post = (body: unknown, headers: Record<string, string> = {}) =>
  new Request("https://x/api/proofs", { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });

for (const [name, make] of [["D1 (schema.sql on SQLite)", () => new D1Store(fakeD1())], ["memory", () => new MemoryStore()]] as const) {
  test(`${name}: publish, look up, count, find by hash`, async () => {
    const store: LedgerStore = make();
    const receipt = await createProof({ blob: blob(), kind: "photo", fileName: "a.png", device });
    const res = await handlePublish(post({ receipt, trustScore: 12 }), store, { ip: "1.1.1.1" });
    assert.equal(res.status, 201);
    const { proof } = (await res.json()) as { proof: { id: string; trustScore: number; verifiedCount: number; deviceSummary: string } };
    assert.equal(proof.id, receipt.payload.proofId);
    assert.equal(proof.trustScore, 100, "live capture is always 100");
    assert.equal(proof.verifiedCount, 1);
    assert.equal(proof.deviceSummary, "Android · Chrome (mobile) · Africa/Nairobi");

    const g1 = (await (await handleGet(proof.id, store)).json()) as { proof: { verifiedCount: number; payload: { sha256: string } } };
    const g2 = (await (await handleGet(proof.id.toLowerCase(), store)).json()) as { proof: { verifiedCount: number } };
    assert.equal(g1.proof.verifiedCount, 2);
    assert.equal(g2.proof.verifiedCount, 3);
    assert.equal(g1.proof.payload.sha256, receipt.payload.sha256);

    assert.equal((await handleFindByHash(receipt.payload.sha256, store)).status, 200);
    assert.equal((await handleGet("VP-0000-00000", store)).status, 404);

    // re-publishing the same proof is idempotent
    assert.equal((await handlePublish(post({ receipt }), store, { ip: "1.1.1.1" })).status, 200);
  });

  test(`${name}: rejects edited receipts, duplicates under a new ID, oversized bodies and floods`, async () => {
    const store: LedgerStore = make();
    const receipt = await createProof({ blob: blob(2), kind: "file", fileName: "b.png", device });
    const edited = structuredClone(receipt);
    edited.payload.sha256 = "0".repeat(64);
    assert.equal((await handlePublish(post({ receipt: edited }), store, { ip: "2.2.2.2" })).status, 422);

    const ok = await handlePublish(post({ receipt, trustScore: 150 }), store, { ip: "2.2.2.2" });
    assert.equal(ok.status, 201);
    assert.equal(((await ok.json()) as { proof: { trustScore: number } }).proof.trustScore, 99, "imported files never claim 100");

    const sameFile = await createProof({ blob: blob(2), kind: "file", fileName: "b.png", device });
    assert.equal((await handlePublish(post({ receipt: sameFile }), store, { ip: "2.2.2.2" })).status, 409);

    const big = post({ receipt, media: "x".repeat(20_000) });
    assert.equal((await handlePublish(big, store, { ip: "2.2.2.2" })).status, 413);

    const flood = { ip: "3.3.3.3", limitPerHour: 2 };
    await handlePublish(post({ receipt }), store, flood);
    await handlePublish(post({ receipt }), store, flood);
    assert.equal((await handlePublish(post({ receipt }), store, flood)).status, 429);
  });
}
