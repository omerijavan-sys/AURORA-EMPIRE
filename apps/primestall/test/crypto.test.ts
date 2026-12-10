import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { test } from "node:test";
import { signLink, verifyLink, verifyPaystackSignature } from "../lib/server/crypto.ts";

const SECRET = "sk_test_abc123";

test("Paystack signature: HMAC-SHA512 of the raw body", async () => {
  const body = JSON.stringify({ event: "charge.success", data: { reference: "PSX", amount: 100 } });
  const sig = createHmac("sha512", SECRET).update(body).digest("hex");
  assert.equal(await verifyPaystackSignature(body, sig, SECRET), true);
  assert.equal(await verifyPaystackSignature(body, sig.toUpperCase(), SECRET), true);
  assert.equal(await verifyPaystackSignature(body.replace("100", "1"), sig, SECRET), false, "tampered body");
  assert.equal(await verifyPaystackSignature(body, sig, "sk_test_other"), false, "wrong key");
  assert.equal(await verifyPaystackSignature(body, null, SECRET), false);
  assert.equal(await verifyPaystackSignature(body, "abc", SECRET), false);
  // Re-serialised JSON is a different body: we must verify the raw bytes, not a parsed copy.
  const pretty = JSON.stringify(JSON.parse(body), null, 1);
  assert.equal(await verifyPaystackSignature(pretty, sig, SECRET), false);
});

test("download links are signed and expire", async () => {
  const now = 1_800_000_000_000;
  const tok = await signLink({ ref: "PSAAAA", item: "main", exp: now + 1000 }, "s".repeat(32));
  assert.deepEqual(await verifyLink(tok, "s".repeat(32), now), { ref: "PSAAAA", item: "main", exp: now + 1000 });
  assert.equal(await verifyLink(tok, "s".repeat(32), now + 1001), null, "expired");
  assert.equal(await verifyLink(tok, "t".repeat(32), now), null, "other secret");
  const [payload, sig] = tok.split(".");
  const forged = Buffer.from(JSON.stringify(["PSBBBB", "main", now + 1000])).toString("base64url");
  assert.equal(await verifyLink(`${forged}.${sig}`, "s".repeat(32), now), null, "swapped payload");
  assert.equal(await verifyLink(`${payload}.${sig}x`, "s".repeat(32), now), null);
  assert.equal(await verifyLink(`${payload}`, "s".repeat(32), now), null);
});
