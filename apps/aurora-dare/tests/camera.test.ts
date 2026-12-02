import assert from "node:assert/strict";
import test from "node:test";
import { cameraProblem, pickFormat, publicSite, wrapLines } from "../lib/camera";
import { softCeiling } from "../lib/sound";

test("MP4 is chosen when the phone can make it, otherwise WebM", () => {
  assert.equal(pickFormat(() => true)!.ext, "mp4");
  assert.equal(pickFormat((m) => m.startsWith("video/webm"))!.ext, "webm");
  assert.equal(pickFormat(() => false), null);
});

test("dare words wrap and never run past the box", () => {
  const measure = (t: string) => t.length * 10;
  assert.deepEqual(wrapLines(measure, "one two three four", 90, 5), ["one two", "three", "four"]);
  const cut = wrapLines(measure, "alpha beta gamma delta epsilon zeta eta theta", 100, 2);
  assert.equal(cut.length, 2);
  assert.ok(cut[1].endsWith("...") && measure(cut[1]) <= 100);
});

test("camera problems are explained", () => {
  assert.match(cameraProblem(null, false), /secure/);
  assert.match(cameraProblem({ name: "NotAllowedError" }, true), /permission/);
});

test("only a public address is printed on the video", () => {
  assert.equal(publicSite("www.aurora-dare.netlify.app"), "aurora-dare.netlify.app");
  assert.equal(publicSite("dare.co.ke"), "dare.co.ke");
  assert.equal(publicSite("aurora-empire.vercel.app", "/dare"), "aurora-empire.vercel.app/dare");
  assert.equal(publicSite("localhost", "/dare"), undefined);
  for (const host of ["localhost", "127.0.0.1", "192.168.0.12", "[::1]", "macbook.local", "app.localhost", "dare.test"]) assert.equal(publicSite(host), undefined, host);
});

test("loud sounds stop short of crackling", () => {
  const curve = softCeiling();
  assert.ok(Math.max(...curve) < 0.99 && Math.min(...curve) > -0.99);
  assert.equal(curve[(curve.length - 1) / 2], 0);
  // A quiet signal (it arrives at half size) comes out as loud as it started.
  assert.ok(Math.abs(curve[Math.round((curve.length - 1) * 0.625)] - 0.5) < 0.002);
  assert.ok(curve.every((v, i) => i === 0 || v >= curve[i - 1]));
});
