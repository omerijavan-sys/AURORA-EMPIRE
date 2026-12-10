import assert from "node:assert/strict";
import { test } from "node:test";
import { buildStudyNotes } from "../src/lib/notes/extract.ts";
import { splitSentences, tidySentence } from "../src/lib/notes/text.ts";
import { LECTURE, MEETING } from "./fixtures.ts";

test("lecture: finds the defined terms with their definitions and timestamps", () => {
  const n = buildStudyNotes(LECTURE);
  const terms = n.definitions.map((d) => d.term);
  for (const t of ["Neural Network", "Activation Function", "Backpropagation", "Overfitting"]) assert.ok(terms.includes(t), `missing ${t}: ${terms}`);
  const bp = n.definitions.find((d) => d.term === "Backpropagation")!;
  assert.match(bp.definition, /^The algorithm that computes the gradient/);
  assert.equal(bp.at, 27.8);
});

test("lecture: action items carry owner and due date, and definitions aren't mistaken for tasks", () => {
  const n = buildStudyNotes(LECTURE);
  const texts = n.actionItems.map((a) => a.text);
  assert.ok(texts.some((t) => /read chapter four/.test(t)));
  assert.equal(n.actionItems.find((a) => /chapter four/.test(a.text))?.due, "Friday");
  const sarah = n.actionItems.find((a) => /Sarah/.test(a.text));
  assert.equal(sarah?.owner, "Sarah");
  assert.equal(sarah?.due, "tomorrow");
  assert.ok(texts.some((t) => /install Python/.test(t)));
  assert.ok(!texts.some((t) => /activation function/i.test(t)), "a definition was listed as a task");
});

test("lecture: summary, takeaways, keywords and flashcards", () => {
  const n = buildStudyNotes(LECTURE);
  assert.ok(n.summary.length >= 3);
  assert.ok(n.summary.every((p, i, a) => i === 0 || a[i - 1].at <= p.at), "summary keeps transcript order");
  assert.ok(n.keyTakeaways.some((k) => /important thing to remember/.test(k.text)), "cue phrases surface as takeaways");
  assert.ok(n.keywords.includes("gradient descent"));
  assert.ok(n.flashcards.length >= 4);
  assert.equal(n.flashcards[0].kind, "definition");
  const cloze = n.flashcards.find((c) => c.kind === "cloze");
  assert.ok(cloze && cloze.front.includes("_____") && !cloze.front.toLowerCase().includes(cloze.back.toLowerCase()));
  assert.ok(n.tldr.length > 20);
  assert.ok(n.suggestedTitle.length > 3);
  assert.equal(n.stats.sentences, 13);
});

test("meeting: owners, relative due dates, questions skipped", () => {
  const a = buildStudyNotes(MEETING).actionItems;
  assert.deepEqual(
    a.map((x) => [x.owner, x.due]),
    [
      ["Mike", "next Tuesday"],
      ["Us", undefined],
      [undefined, "the end of the month"],
    ],
  );
  assert.ok(!a.some((x) => x.text.endsWith("?")));
});

test("empty and noise-only transcripts don't crash", () => {
  const n = buildStudyNotes([]);
  assert.equal(n.summary.length, 0);
  assert.equal(n.tldr, "");
  const one = buildStudyNotes([{ start: 0, end: 2, text: "Hello there." }]);
  assert.equal(one.summary.length, 1);
});

test("sentences split across Whisper segments keep the start of their first segment", () => {
  const s = splitSentences([
    { start: 0, end: 3, text: " The mitochondria is the" },
    { start: 3, end: 6, text: " powerhouse of the cell. Dr. Smith said so." },
  ]);
  assert.equal(s.length, 2);
  assert.equal(s[0].text, "The mitochondria is the powerhouse of the cell.");
  assert.equal(s[0].start, 0);
  assert.equal(s[1].text, "Dr. Smith said so.");
  assert.equal(s[1].start, 3);
});

test("tidySentence drops spoken fillers", () => {
  assert.equal(tidySentence("so, um, okay we need to uh finish this"), "We need to finish this");
});
