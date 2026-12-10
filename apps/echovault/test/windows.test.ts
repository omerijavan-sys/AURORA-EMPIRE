import assert from "node:assert/strict";
import { test } from "node:test";
import { SAMPLE_RATE, planWindows, rms } from "../src/lib/audio/windows.ts";

function speechWithPauses(seconds: number, pauses: number[]): Float32Array {
  const a = new Float32Array(seconds * SAMPLE_RATE);
  for (let i = 0; i < a.length; i++) a[i] = 0.3 * Math.sin(i / 7) * (0.6 + 0.4 * Math.sin(i / 900));
  for (const p of pauses) a.fill(0, Math.floor(p * SAMPLE_RATE), Math.floor((p + 0.4) * SAMPLE_RATE));
  return a;
}

test("windows cover the audio contiguously and stay under Whisper's 30 s", () => {
  const a = speechWithPauses(95, [26, 51, 79]);
  const w = planWindows(a);
  assert.equal(w[0].start, 0);
  assert.equal(w.at(-1)!.end, a.length);
  for (let i = 1; i < w.length; i++) assert.equal(w[i].start, w[i - 1].end);
  for (const x of w.slice(0, -1)) assert.ok((x.end - x.start) / SAMPLE_RATE <= 28);
  assert.ok((w.at(-1)!.end - w.at(-1)!.start) / SAMPLE_RATE <= 30);
});

test("cuts land inside the pauses", () => {
  const pauses = [26, 51, 79];
  const w = planWindows(speechWithPauses(95, pauses));
  for (const x of w.slice(0, -1)) {
    const t = x.end / SAMPLE_RATE;
    assert.ok(pauses.some((p) => t >= p && t <= p + 0.4), `cut at ${t.toFixed(2)} s isn't in a pause`);
  }
});

test("short audio is one window; no tiny tail", () => {
  assert.equal(planWindows(new Float32Array(10 * SAMPLE_RATE)).length, 1);
  assert.equal(planWindows(new Float32Array(29.5 * SAMPLE_RATE)).length, 1);
  assert.equal(planWindows(new Float32Array(0)).length, 0);
});

test("rms", () => {
  assert.equal(rms(new Float32Array(100)), 0);
  assert.ok(Math.abs(rms(new Float32Array(100).fill(0.5)) - 0.5) < 1e-6);
});
