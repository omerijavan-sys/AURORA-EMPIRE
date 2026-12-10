import assert from "node:assert/strict";
import { test } from "node:test";
import { chunksToSegments, formatClock, isNoise, segmentAt } from "../src/lib/transcript.ts";

test("chunks are offset into absolute time; a null end is clamped to the window end", () => {
  const s = chunksToSegments(
    [
      { timestamp: [0, 4.2], text: " Hello   world." },
      { timestamp: [4.2, null], text: " Still talking" },
    ],
    56,
    83.5,
  );
  assert.deepEqual(s, [
    { start: 56, end: 60.2, text: "Hello world." },
    { start: 60.2, end: 83.5, text: "Still talking" },
  ]);
});

test("Whisper non-speech markers are dropped", () => {
  assert.ok(isNoise("[BLANK_AUDIO]"));
  assert.ok(isNoise(" (music) "));
  assert.ok(isNoise("..."));
  assert.ok(!isNoise("Music theory is fun."));
  assert.equal(chunksToSegments([{ timestamp: [0, 2], text: "[BLANK_AUDIO]" }], 0, 2).length, 0);
});

test("segmentAt finds the playing line", () => {
  const segs = [
    { start: 0, end: 4, text: "a" },
    { start: 4, end: 9, text: "b" },
    { start: 20, end: 25, text: "c" },
  ];
  assert.equal(segmentAt(segs, 0), 0);
  assert.equal(segmentAt(segs, 5), 1);
  assert.equal(segmentAt(segs, 15), -1);
  assert.equal(segmentAt(segs, 30), 2);
});

test("formatClock", () => {
  assert.equal(formatClock(75), "1:15");
  assert.equal(formatClock(3725), "1:02:05");
  assert.equal(formatClock(-3), "0:00");
});
