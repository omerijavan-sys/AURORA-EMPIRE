import assert from "node:assert/strict";
import { test } from "node:test";
import { SYNC_CODE, VAULT_ID, deriveSyncKeys, newSyncCode, normalizeSyncCode, openItem, sealItem } from "../src/lib/sync/crypto.ts";

test("sync codes: format and forgiving input", () => {
  const code = newSyncCode();
  assert.match(code, SYNC_CODE);
  assert.equal(normalizeSyncCode(code.toLowerCase().replace(/-/g, " ")), code);
  assert.equal(normalizeSyncCode("OIL0-0000-0000-0000-0000-0000"), "0110-0000-0000-0000-0000-0000");
  assert.equal(normalizeSyncCode("too short"), null);
});

test("same code → same vault id on every device; different code → different vault", async () => {
  const code = newSyncCode();
  const a = await deriveSyncKeys(code);
  const b = await deriveSyncKeys(code);
  assert.match(a.vaultId, VAULT_ID);
  assert.equal(a.vaultId, b.vaultId);
  assert.notEqual((await deriveSyncKeys(newSyncCode())).vaultId, a.vaultId);
});

test("items are encrypted end to end", async () => {
  const code = newSyncCode();
  const a = await deriveSyncKeys(code);
  const b = await deriveSyncKeys(code);
  const item = { id: "abc", title: "Secret lecture", segments: [{ start: 0, end: 1, text: "classified" }] };
  const sealed = await sealItem(a.key, item);
  assert.ok(!sealed.includes("Secret"));
  assert.deepEqual(await openItem(b.key, sealed), item);
  const other = await deriveSyncKeys(newSyncCode());
  await assert.rejects(openItem(other.key, sealed));
  // Fresh IV each time.
  assert.notEqual(await sealItem(a.key, item), sealed);
});
