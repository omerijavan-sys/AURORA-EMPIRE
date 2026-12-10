// Crypto engine tests. Node 22+ runs them directly (built-in type stripping + Web Crypto): `npm test`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createProof, verifyFile, parseReceipt, canonicalJson } from "../src/lib/crypto/index.ts";

const device = { userAgent: "test-agent", language: "en", timeZone: "Africa/Nairobi", platform: "test" };
const photo = () => new Blob([new Uint8Array([137, 80, 78, 71, 1, 2, 3, 4, 5, 6])], { type: "image/png" });

test("canonical JSON sorts keys at every depth", () => {
  assert.equal(canonicalJson({ b: 1, a: { d: [1, { z: 0, y: 1 }], c: "x" } }), '{"a":{"c":"x","d":[1,{"y":1,"z":0}]},"b":1}');
});

test("an untouched file verifies as authentic", async () => {
  const receipt = await createProof({ blob: photo(), kind: "photo", fileName: "a.png", device, capturedAtMs: 1_700_000_000_123 });
  assert.match(receipt.payload.proofId, /^VP-[0-9A-Z]{4}-[0-9A-Z]{5}$/);
  assert.equal(receipt.payload.capturedAt, "2023-11-14T22:13:20.123Z");
  assert.ok(receipt.signature.publicKeyJwk.x && receipt.signature.publicKeyJwk.y);
  const result = await verifyFile(photo(), parseReceipt(JSON.parse(JSON.stringify(receipt))));
  assert.equal(result.verdict, "authentic");
  assert.ok(result.signatureValid && result.keyBound && result.hashMatch);
});

test("changing a single byte is detected as tampered", async () => {
  const receipt = await createProof({ blob: photo(), kind: "photo", fileName: "a.png", device });
  const bytes = new Uint8Array(await photo().arrayBuffer());
  bytes[9] ^= 1;
  const result = await verifyFile(new Blob([bytes]), receipt);
  assert.equal(result.verdict, "tampered");
  assert.equal(result.hashMatch, false);
});

test("editing the receipt's hash to match a doctored file breaks the signature", async () => {
  const receipt = await createProof({ blob: photo(), kind: "photo", fileName: "a.png", device });
  const doctored = new Blob([new Uint8Array([9, 9, 9])]);
  const { sha256Blob } = await import("../src/lib/crypto/hash.ts");
  const edited = structuredClone(receipt);
  edited.payload.sha256 = await sha256Blob(doctored);
  const result = await verifyFile(doctored, edited);
  assert.equal(result.hashMatch, true);
  assert.equal(result.signatureValid, false);
  assert.equal(result.verdict, "forged-receipt");
});

test("swapping in another key is caught by the key fingerprint", async () => {
  const a = await createProof({ blob: photo(), kind: "photo", fileName: "a.png", device });
  const b = await createProof({ blob: photo(), kind: "photo", fileName: "a.png", device });
  const mixed = structuredClone(a);
  mixed.signature.publicKeyJwk = b.signature.publicKeyJwk;
  const result = await verifyFile(photo(), mixed);
  assert.equal(result.verdict, "forged-receipt");
});

test("parseReceipt rejects things that are not receipts", () => {
  assert.throws(() => parseReceipt({ hello: 1 }), /Not a VeriPulse receipt/);
  assert.throws(() => parseReceipt(null));
});
