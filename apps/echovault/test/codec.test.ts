import assert from "node:assert/strict";
import { test } from "node:test";
import { buildStudyNotes } from "../src/lib/notes/extract.ts";
import { NOTE_ID, buildSharedNotes, gzipText, newNoteId, packNotes, parseSharedNotes, toBase64Url, unpackNotes } from "../src/lib/share/codec.ts";
import { LECTURE } from "./fixtures.ts";

const session = { title: "Neural nets", createdAt: Date.UTC(2026, 11, 10), durationSec: 84, segments: LECTURE, notes: buildStudyNotes(LECTURE) };

test("pack → unpack round-trips, transcript only when asked", async () => {
  const without = buildSharedNotes(session);
  assert.equal(without.transcript, undefined);
  const back = await unpackNotes(await packNotes(without));
  assert.deepEqual(back, without);
  const withT = await unpackNotes(await packNotes(buildSharedNotes(session, { transcript: true })));
  assert.equal(withT.transcript?.length, LECTURE.length);
});

test("compression keeps links small", async () => {
  const packed = await packNotes(buildSharedNotes(session, { transcript: true }));
  assert.ok(packed.length < JSON.stringify(buildSharedNotes(session, { transcript: true })).length);
  assert.match(packed, /^[A-Za-z0-9_-]+$/);
});

test("validation rejects foreign JSON and trims oversized fields", () => {
  assert.throws(() => parseSharedNotes({ format: "other", v: 1 }));
  assert.throws(() => parseSharedNotes(null));
  const n = parseSharedNotes({ ...buildSharedNotes(session), title: "x".repeat(500), summary: Array.from({ length: 50 }, () => ({ text: "y".repeat(2000), at: 1 })) });
  assert.equal(n.title.length, 140);
  assert.equal(n.summary.length, 20);
  assert.equal(n.summary[0].text.length, 600);
  assert.throws(() => parseSharedNotes({ ...buildSharedNotes(session), durationSec: -5 }));
});

test("a small gzip bomb is refused", async () => {
  const bomb = toBase64Url(await gzipText(" ".repeat(2_000_000)));
  assert.ok(bomb.length < 64 * 1024);
  await assert.rejects(unpackNotes(bomb), /too large/);
});

test("note ids", () => {
  for (let i = 0; i < 50; i++) assert.match(newNoteId(), NOTE_ID);
});
