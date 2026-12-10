import assert from "node:assert/strict";
import { test } from "node:test";
import { analyze } from "../src/lib/intel/classify.ts";
import { deriveSyncKeys, newSyncCode, normalizeSyncCode, openItem, sealItem } from "../src/lib/sync/crypto.ts";
import { csvField, expensesCsv, spendSummary } from "../src/lib/vault/csv.ts";
import { newDataKey, seal, sealJson, unseal, unsealJson, unwrapDataKey, wrapDataKey } from "../src/lib/vault/crypto.ts";
import { searchDocs, snippet } from "../src/lib/vault/search.ts";
import type { DocRecord } from "../src/lib/vault/types.ts";
import { INVOICE, LEASE, RECEIPT, RECEIPT_BAD } from "./fixtures.ts";

const NOW = new Date(Date.UTC(2026, 11, 10));
function doc(id: string, text: string, extra: Partial<DocRecord> = {}): DocRecord {
  const insights = analyze(text, undefined, NOW);
  return { id, title: id, createdAt: Date.parse("2026-12-09"), updatedAt: 1, pages: [], ocr: "done", text, kind: insights.kind, insights, ...extra };
}

test("vault encryption round-trips JSON and bytes; tampering fails", async () => {
  const key = await newDataKey();
  const sealed = await sealJson(key, { a: 1, s: "KSh 935" });
  assert.deepEqual(await unsealJson(key, sealed), { a: 1, s: "KSh 935" });
  assert.ok(!new TextDecoder().decode(sealed).includes("935"));
  const bytes = new Uint8Array([1, 2, 3, 4, 5]);
  const s2 = await seal(key, bytes);
  assert.deepEqual(await unseal(key, s2), bytes);
  s2[20] ^= 1;
  await assert.rejects(unseal(key, s2));
});

test("passcode wraps the data key; wrong passcode is rejected", async () => {
  const key = await newDataKey();
  const sealed = await sealJson(key, "secret page");
  const wrapped = await wrapDataKey(key, "1234-abcd", 1000);
  const again = await unwrapDataKey(wrapped, "1234-abcd");
  assert.equal(await unsealJson(again, sealed), "secret page");
  await assert.rejects(unwrapDataKey(wrapped, "1235-abcd"), /Wrong passcode/);
});

test("sync codes and end-to-end sealed records", async () => {
  const code = newSyncCode();
  assert.equal(normalizeSyncCode(code.toLowerCase().replace(/-/g, " ")), code);
  assert.equal(normalizeSyncCode("too-short"), null);
  const a = await deriveSyncKeys(code);
  const b = await deriveSyncKeys(code);
  assert.equal(a.vaultId, b.vaultId);
  assert.match(a.vaultId, /^[0-9a-f]{64}$/);
  const ct = await sealItem(a.key, { title: "Lease", text: "The Tenant shall pay rent" });
  assert.ok(!ct.includes("Tenant"));
  assert.deepEqual(await openItem(b.key, ct), { title: "Lease", text: "The Tenant shall pay rent" });
  await assert.rejects(openItem((await deriveSyncKeys(newSyncCode())).key, ct));
});

test("expense CSV: header, rows sorted by date, quoting, formula injection guarded", () => {
  const docs = [doc("naivas", RECEIPT), doc("java", RECEIPT_BAD), doc("lease", LEASE), doc("acme", INVOICE)];
  const csv = expensesCsv(docs);
  assert.ok(csv.startsWith("﻿Date,Merchant,Category"));
  const lines = csv.trim().split("\r\n");
  assert.equal(lines.length, 4); // header + 3 receipts (the lease is not an expense)
  assert.ok(lines[1].startsWith("2026-03-12,JAVA HOUSE,Dining,receipt,1990.00"), lines[1]);
  assert.ok(lines[2].startsWith("2026-12-01,ACME Web Services Ltd,"), lines[2]);
  assert.ok(lines[3].includes(",935.00,KES,129.00,M-PESA,"), lines[3]);
  assert.equal(csvField('=HYPERLINK("x")'), `"'=HYPERLINK(""x"")"`);
  assert.equal(csvField("-12.50"), "-12.50");
  assert.equal(csvField("a,b"), '"a,b"');
});

test("spend summary per currency, by category and this month", () => {
  const docs = [doc("naivas", RECEIPT), doc("acme", INVOICE), doc("java", RECEIPT_BAD.replace("TOTAL", "TOTAL KES"))];
  const [kes] = spendSummary(docs, NOW);
  assert.equal(kes.currency, "KES");
  assert.equal(kes.count, 2);
  assert.equal(kes.total, 2925);
  assert.equal(kes.thisMonth, 935);
  assert.deepEqual(kes.byCategory.map((c) => c.category), ["Dining", "Groceries"]);
});

test("search matches every word across text, merchant, parties and flags", () => {
  const docs = [doc("naivas", RECEIPT), doc("lease", LEASE, { pinned: true }), doc("acme", INVOICE)];
  assert.deepEqual(searchDocs(docs, "naivas sugar").map((d) => d.id), ["naivas"]);
  assert.deepEqual(searchDocs(docs, "otieno").map((d) => d.id), ["lease"]);
  assert.deepEqual(searchDocs(docs, "renews automatically").map((d) => d.id), ["lease"]);
  assert.deepEqual(searchDocs(docs, "", "receipt").map((d) => d.id).sort(), ["acme", "naivas"]);
  assert.equal(searchDocs(docs, "")[0].id, "lease"); // pinned first
  assert.match(snippet(LEASE, "deposit"), /security deposit/);
});
