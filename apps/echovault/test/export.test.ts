import assert from "node:assert/strict";
import { test } from "node:test";
import { buildStudyNotes } from "../src/lib/notes/extract.ts";
import { fileSlug, toJson, toMarkdown } from "../src/lib/notes/export.ts";
import { LECTURE } from "./fixtures.ts";

const s = { title: "Neural Nets 101", createdAt: Date.UTC(2026, 11, 10, 9, 30), durationSec: 84, segments: LECTURE, notes: buildStudyNotes(LECTURE) };

test("markdown has every section and checkbox tasks", () => {
  const md = toMarkdown(s);
  for (const h of ["# Neural Nets 101", "## Summary", "## Key takeaways", "## Action items", "## Key definitions", "## Flashcards", "## Transcript"]) assert.ok(md.includes(h), h);
  assert.match(md, /- \[ \] .*read chapter four.*due: Friday/);
  assert.match(md, /\*\*Backpropagation\*\*: The algorithm/);
  assert.match(md, /\*\*\[1:09\]\*\* For next week/);
  assert.ok(!toMarkdown(s, { transcript: false }).includes("## Transcript"));
});

test("json export is parseable and complete", () => {
  const j = JSON.parse(toJson(s));
  assert.equal(j.format, "echovault.session");
  assert.equal(j.transcript.length, LECTURE.length);
  assert.equal(j.notes.definitions.length, s.notes.definitions.length);
  assert.equal(j.createdAt, "2026-12-10T09:30:00.000Z");
});

test("file names", () => {
  assert.equal(fileSlug("Lecture: Neural Nets!"), "lecture-neural-nets");
  assert.equal(fileSlug("???"), "echovault-note");
});
