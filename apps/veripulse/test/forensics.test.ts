import { test } from "node:test";
import assert from "node:assert/strict";
import { computeEla, anomalyScore } from "../src/lib/forensics/ela-core.ts";
import { scanMarkers, metadataText } from "../src/lib/forensics/markers.ts";
import { computeTrustScore } from "../src/lib/forensics/score.ts";

function flat(w: number, h: number, v: number) {
  const a = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < a.length; i += 4) a.set([v, v, v, 255], i);
  return a;
}

test("ELA: identical images have zero error and no hotspots", () => {
  const s = computeEla(flat(64, 64, 120), flat(64, 64, 120), 64, 64);
  assert.equal(s.meanError, 0);
  assert.equal(s.hotFraction, 0);
  assert.equal(s.anomaly, 0);
});

test("ELA: a pasted patch with a different error level is flagged as a localized hotspot", () => {
  const w = 256, h = 256;
  const orig = flat(w, h, 120);
  const re = flat(w, h, 121); // low, even error everywhere
  for (let y = 96; y < 128; y++) for (let x = 96; x < 128; x++) {
    const i = (y * w + x) * 4;
    re[i] = re[i + 1] = re[i + 2] = 150; // strong error in one 32×32 patch
  }
  const diff = new Uint8ClampedArray(orig.length);
  const s = computeEla(orig, re, w, h, diff);
  assert.equal(s.blockCols, 16);
  assert.equal(s.hotBlocks.filter((b) => b === 2).length, 4);
  assert.ok(s.anomaly > 0.1, `anomaly ${s.anomaly}`);
  assert.equal(diff[(100 * w + 100) * 4], 30);
});

test("ELA: a lone outlier block is not counted as a splice", () => {
  const w = 256, h = 256;
  const orig = flat(w, h, 120);
  const re = flat(w, h, 121);
  for (let y = 0; y < 16; y++) for (let x = 64; x < 80; x++) { const i = (y * w + x) * 4; re[i] = re[i + 1] = re[i + 2] = 160; }
  const s = computeEla(orig, re, w, h);
  assert.equal(s.hotBlocks.filter((b) => b === 1).length, 1);
  assert.equal(s.hotFraction, 0);
});

test("ELA anomaly ignores uniform noise", () => {
  assert.equal(anomalyScore(0), 0);
  assert.ok(anomalyScore(0.9) < 0.5);
});

test("markers: finds AI and editor signatures in raw bytes", () => {
  const bytes = new TextEncoder().encode("\x00\x01tEXtparameters\x00a cat, Negative prompt: blurry\nSteps: 20, Sampler: Euler a, CFG scale: 7\x00xmp:CreatorTool=Adobe Photoshop 25.0 c2pa.manifest");
  const labels = scanMarkers(metadataText(bytes)).map((m) => m.label);
  assert.ok(labels.includes("AUTOMATIC1111 generation parameters"));
  assert.ok(labels.includes("Adobe Photoshop"));
  assert.ok(labels.includes("C2PA Content Credentials manifest"));
  assert.equal(scanMarkers("plain camera jpeg Canon EOS R5").length, 0);
});

test("score: a valid receipt is the only way to 100", () => {
  const r = computeTrustScore({ receipt: { verdict: "authentic", liveCapture: true } });
  assert.equal(r.score, 100);
  assert.equal(r.verdict, "crypto-verified");
  const best = computeTrustScore({
    metadata: { stripped: false, hasCameraInfo: true, aiMarkers: [], editorMarkers: [], hasC2pa: false },
    ela: { anomaly: 0, hotFraction: 0 },
    ai: { probabilityAi: 0.01 },
  });
  assert.ok(best.score < 100 && best.verdict === "likely-organic", JSON.stringify(best));
});

test("score: AI markers or a confident model force high risk", () => {
  const md = { stripped: true, hasCameraInfo: false, aiMarkers: ["Midjourney"], editorMarkers: [], hasC2pa: false };
  assert.equal(computeTrustScore({ metadata: md }).verdict, "high-risk");
  assert.equal(computeTrustScore({ ai: { probabilityAi: 0.95 } }).verdict, "high-risk");
});

test("score: edits plus ELA hotspots land in suspicious", () => {
  const r = computeTrustScore({
    metadata: { stripped: false, hasCameraInfo: true, aiMarkers: [], editorMarkers: ["Adobe Photoshop"], hasC2pa: false },
    ela: { anomaly: 0.8, hotFraction: 0.05 },
    ai: { probabilityAi: 0.3 },
  });
  assert.equal(r.verdict, "suspicious", JSON.stringify(r));
});

test("score: a sealed imported file is not crypto-verified", () => {
  const r = computeTrustScore({ receipt: { verdict: "authentic", liveCapture: false }, ai: { probabilityAi: 0.97 } });
  assert.equal(r.verdict, "high-risk");
});

test("score: tampered receipt is high risk", () => {
  assert.equal(computeTrustScore({ receipt: { verdict: "tampered", liveCapture: true } }).verdict, "high-risk");
});
