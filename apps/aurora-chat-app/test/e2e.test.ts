import { test } from "node:test";
import assert from "node:assert";
import { Keys, securityCode } from "../src/lib/e2e.ts";

async function make() {
  const pair = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, false, ["deriveKey"]);
  const jwk = await crypto.subtle.exportKey("jwk", pair.publicKey);
  return new Keys(pair.privateKey, { x: jwk.x!, y: jwk.y! });
}
test("both sides read, a third can't, tamper fails", async () => {
  const a = await make(), b = await make(), c = await make();
  const s = await a.seal("Habari 👋", b.pub);
  assert.equal(await b.open(s), "Habari 👋");
  assert.equal(await a.open(s), "Habari 👋");
  assert.equal(await c.open(s), null);
  const bad = { ...s, ct: s.ct.slice(0, -4) + "AAAA" };
  assert.equal(await b.open(bad), null);
  assert.equal(await securityCode(a.pub, b.pub), await securityCode(b.pub, a.pub));
  assert.match(await securityCode(a.pub, b.pub), /^(\d{5} ){11}\d{5}$/);
});
