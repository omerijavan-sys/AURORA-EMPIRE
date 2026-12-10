// AI Study & Action Extractor. Pure TypeScript heuristics that run instantly in the browser (and in Node tests):
// TF-based extractive summary with redundancy control, cue-phrase action items, definition patterns and flashcards.
// Nothing here calls a server or a language model, so results are deterministic for a given transcript.

import type { Segment } from "../transcript.ts";
import { contentWords, isStopword, jaccard, splitSentences, stem, tidySentence, titleCase, tokenize, type Sentence } from "./text.ts";

export interface KeyPoint {
  text: string;
  /** Seconds into the recording, for click-to-seek. */
  at: number;
}

export interface ActionItem {
  text: string;
  at: number;
  owner?: string;
  due?: string;
}

export interface Definition {
  term: string;
  definition: string;
  at: number;
}

export interface Flashcard {
  front: string;
  back: string;
  kind: "definition" | "cloze" | "takeaway";
  at: number;
}

export interface StudyNotes {
  version: 1;
  /** One-line gist: the highest-scoring sentence. */
  tldr: string;
  summary: KeyPoint[];
  keyTakeaways: KeyPoint[];
  actionItems: ActionItem[];
  definitions: Definition[];
  flashcards: Flashcard[];
  keywords: string[];
  suggestedTitle: string;
  stats: { words: number; sentences: number; readingMinutes: number };
}

export const EMPTY_NOTES: StudyNotes = {
  version: 1,
  tldr: "",
  summary: [],
  keyTakeaways: [],
  actionItems: [],
  definitions: [],
  flashcards: [],
  keywords: [],
  suggestedTitle: "",
  stats: { words: 0, sentences: 0, readingMinutes: 0 },
};

// ---------- keywords ----------

interface TermStats {
  tf: Map<string, number>;
  surface: Map<string, string>;
  max: number;
}

function termStats(sentences: Sentence[]): TermStats {
  const tf = new Map<string, number>();
  const surface = new Map<string, Map<string, number>>();
  for (const s of sentences) {
    for (const w of s.words) {
      if (w.length < 3 || isStopword(w) || /^\d+$/.test(w)) continue;
      const k = stem(w);
      tf.set(k, (tf.get(k) ?? 0) + 1);
      const forms = surface.get(k) ?? new Map<string, number>();
      forms.set(w, (forms.get(w) ?? 0) + 1);
      surface.set(k, forms);
    }
  }
  const best = new Map<string, string>();
  for (const [k, forms] of surface) best.set(k, [...forms.entries()].sort((a, b) => b[1] - a[1])[0][0]);
  return { tf, surface: best, max: Math.max(1, ...tf.values()) };
}

/** Top terms and repeated two-word phrases ("neural network"), most frequent first. */
export function extractKeywords(sentences: Sentence[], limit = 10): string[] {
  const { tf, surface } = termStats(sentences);
  const bigrams = new Map<string, number>();
  for (const s of sentences) {
    for (let i = 0; i + 1 < s.words.length; i++) {
      const [a, b] = [s.words[i], s.words[i + 1]];
      if (a.length < 3 || b.length < 3 || isStopword(a) || isStopword(b) || /^\d+$/.test(a) || /^\d+$/.test(b)) continue;
      const key = `${a} ${b}`;
      bigrams.set(key, (bigrams.get(key) ?? 0) + 1);
    }
  }
  const phrases = [...bigrams.entries()].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]);
  const picked: string[] = [];
  const covered = new Set<string>();
  for (const [p, n] of phrases) {
    if (picked.length >= Math.ceil(limit / 2)) break;
    picked.push(p);
    for (const w of p.split(" ")) covered.add(stem(w));
  }
  const singles = [...tf.entries()].filter(([k, n]) => n >= 2 && k.length >= 4 && !covered.has(k)).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  for (const [k] of singles) {
    if (picked.length >= limit) break;
    const w = surface.get(k) ?? k;
    if (!picked.some((p) => p.split(" ").includes(w))) picked.push(w);
  }
  return picked;
}

// ---------- summary ----------

const CUES =
  /\b(important|importantly|key|crucial|essential|remember|in summary|to summarize|in conclusion|the main|main point|the point is|takeaway|in short|overall|the goal|the reason|because of this|therefore|this means|the result|significant|exam|will be tested|note that|keep in mind)\b/i;

function scoreSentences(sentences: Sentence[], stats: TermStats): number[] {
  const n = sentences.length;
  return sentences.map((s, i) => {
    const words = s.words.filter((w) => w.length > 2 && !isStopword(w));
    const len = s.words.length;
    if (len < 5 || words.length < 2) return 0;
    let tfSum = 0;
    const seen = new Set<string>();
    for (const w of words) {
      const k = stem(w);
      if (seen.has(k)) continue;
      seen.add(k);
      const f = stats.tf.get(k) ?? 0;
      if (f > 1) tfSum += f / stats.max;
    }
    let score = tfSum / Math.sqrt(words.length);
    if (CUES.test(s.text)) score *= 1.6;
    if (n > 6 && i < Math.ceil(n * 0.1)) score *= 1.2; // openings often state the topic
    if (n > 6 && i >= Math.floor(n * 0.9)) score *= 1.1; // closings often recap
    if (len > 45) score *= 0.75;
    if (s.text.trim().endsWith("?")) score *= 0.6;
    return score;
  });
}

function pickDiverse(sentences: Sentence[], scores: number[], count: number, exclude = new Set<number>()): Sentence[] {
  const order = sentences.map((s, i) => i).filter((i) => scores[i] > 0 && !exclude.has(i)).sort((a, b) => scores[b] - scores[a]);
  const chosen: Sentence[] = [];
  for (const i of order) {
    if (chosen.length >= count) break;
    const cw = contentWords(sentences[i].text);
    if (chosen.some((c) => jaccard(contentWords(c.text), cw) > 0.45)) continue;
    chosen.push(sentences[i]);
  }
  return chosen;
}

// ---------- action items ----------

const ACTION_CUE =
  /\b(need(?:s)? to|have to|has to|must|should|got to|gotta|let['’]s|let us|make sure|don'?t forget|remember to|be sure to|follow[ -]up|action item|to-?do|assign(?:ed)? to|deadline|due (?:on|by|date)|by (?:tomorrow|tonight|monday|tuesday|wednesday|thursday|friday|saturday|sunday|next week|end of)|(?:i|we|you|they|he|she|[A-Z][a-z]+) ?(?:will|'ll) (?:send|share|follow|schedule|review|update|prepare|finish|email|call|check|look|write|draft|book|set up|create|fix|test|submit|organi[sz]e|reach out|get back|put together|circulate|confirm|send out))\b/i;

const IMPERATIVE =
  /^(?:please\s+)?(send|email|call|review|prepare|finish|read|submit|schedule|book|update|check|write|complete|study|practice|practise|buy|bring|confirm|draft|share|test|fix|plan|research|revise|memori[sz]e|register|sign up|set up|follow up|reach out|contact|organi[sz]e|create|finali[sz]e|pay|order|call)\b/i;

const NOT_ACTION = /\b(you (?:should|must) (?:know|understand|notice|see|remember that)|should be|must be|have to be|has to be|need to be|needs to be|would)\b/i;

const DUE =
  /\b(?:by|before|on|due|until|no later than)\s+((?:this|next)\s+(?:week|month|monday|tuesday|wednesday|thursday|friday|saturday|sunday)|today|tonight|tomorrow|monday|tuesday|wednesday|thursday|friday|saturday|sunday|(?:the )?end of (?:the )?(?:day|week|month|term|semester)|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.? \d{1,2}(?:st|nd|rd|th)?|\d{1,2}(?:st|nd|rd|th)? (?:of )?(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*|(?:\d{1,2}(?::\d{2})? ?(?:am|pm)))\b/i;

const OWNER = /^(I|We|You|They|[A-Z][a-z]+(?: [A-Z][a-z]+)?)\s+(?:will|'ll|need(?:s)? to|should|must|ha(?:s|ve) to|(?:is|are) going to)\b/;
const NOT_NAMES = new Set(["So", "And", "But", "Then", "Now", "Everyone", "Everybody", "Somebody", "Someone", "This", "That", "It", "There", "He", "She", "Okay", "Well"]);

export function extractActions(sentences: Sentence[]): ActionItem[] {
  const out: ActionItem[] = [];
  for (const s of sentences) {
    const text = tidySentence(s.text);
    if (text.endsWith("?") || s.words.length < 3 || s.words.length > 45) continue;
    const cue = ACTION_CUE.test(text) || IMPERATIVE.test(text);
    if (!cue || NOT_ACTION.test(text)) continue;
    const item: ActionItem = { text: text.replace(/[.!]+$/, ""), at: s.start };
    const due = text.match(DUE)?.[1] ?? text.match(/\b(today|tonight|tomorrow|next week|this week)\b/i)?.[1];
    if (due) item.due = due.replace(/\.$/, "");
    const owner = text.match(OWNER)?.[1];
    if (owner && !NOT_NAMES.has(owner)) item.owner = owner === "I" ? "Me" : owner === "We" ? "Us" : owner;
    if (!out.some((o) => jaccard(contentWords(o.text), contentWords(item.text)) > 0.6)) out.push(item);
  }
  return out.slice(0, 20);
}

// ---------- definitions ----------

const BAD_SUBJECT =
  /^(?:it|this|that|these|those|there|here|he|she|they|we|i|you|what|which|who|everything|something|anything|nothing|one|the answer|the problem|the question|the thing|the idea|my|our|your|his|her|their|today|now|so|and|but|all|each|some|that's|it's|there's|here's|another|the other|the first|the second|the next|the last|the same)\b/i;

const DEF_PATTERNS: RegExp[] = [
  // "A neuron is defined as …", "X is called …"
  /^(?:the\s+|an?\s+)?(?<term>[a-z][\w\s'()-]{1,48}?)\s+(?:is|are)\s+(?:defined as|known as|described as)\s+(?<def>.{8,})$/i,
  // "X refers to …", "X means …", "X stands for …"
  /^(?:the\s+(?:term\s+|word\s+)?|an?\s+)?(?<term>[a-z][\w\s'()-]{1,48}?)\s+(?:refers to|means|stands for|describes|is the term for|is the name for)\s+(?<def>.{8,})$/i,
  // "By X we mean …"
  /^by\s+(?<term>[a-z][\w\s'()-]{1,48}?),?\s+(?:we|I)\s+mean\s+(?<def>.{8,})$/i,
  // "We call this X" style handled separately. Plain "X is a/an/the …"
  /^(?:the\s+|an?\s+)?(?<term>[a-z][\w'()-]*(?:\s+[a-z][\w'()-]*){0,3})\s+(?:is|are)\s+(?<def>(?:a|an|the|basically|essentially|simply|just|any|one of|when|where|how|what)\b.{8,})$/i,
];

const CALLED = /^(?<def>.{12,}?),?\s+(?:which\s+)?(?:is\s+)?(?:we|is|are|it's|they're)\s+(?:call(?:ed)?|known as|named)\s+(?:an?\s+|the\s+)?(?<term>[a-z][\w\s'-]{1,40}?)[.!]?$/i;

function cleanTerm(t: string): string {
  return t.replace(/^(?:so|okay|and|now|basically|well)\s+/i, "").replace(/[,"']/g, "").trim();
}

function cleanDef(d: string): string {
  let t = d.trim().replace(/[.!]+$/, "");
  t = t.replace(/^(?:basically|essentially|simply|just)\s+/i, "");
  return t ? t[0].toUpperCase() + t.slice(1) : t;
}

export function extractDefinitions(sentences: Sentence[]): Definition[] {
  const out: Definition[] = [];
  const seen = new Set<string>();
  const add = (term: string, def: string, at: number) => {
    term = cleanTerm(term);
    def = cleanDef(def);
    const key = term.toLowerCase();
    const termWords = tokenize(term);
    if (!term || termWords.length > 5 || seen.has(key) || BAD_SUBJECT.test(term) || termWords.every(isStopword)) return;
    if (tokenize(def).length < 3 || tokenize(def).length > 50) return;
    seen.add(key);
    out.push({ term: /^[a-z]/.test(term) && termWords.length <= 4 ? titleCase(term) : term, definition: def, at });
  };
  for (const s of sentences) {
    const text = tidySentence(s.text);
    if (text.endsWith("?")) continue;
    const called = text.match(CALLED);
    if (called?.groups) {
      add(called.groups.term, called.groups.def, s.start);
      continue;
    }
    for (const re of DEF_PATTERNS) {
      const m = text.match(re);
      if (m?.groups) {
        add(m.groups.term, m.groups.def, s.start);
        break;
      }
    }
  }
  return out.slice(0, 15);
}

// ---------- flashcards ----------

function cloze(sentence: string, keyword: string): string | null {
  const re = new RegExp(`\\b${keyword.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i");
  if (!re.test(sentence)) return null;
  return sentence.replace(re, "_____");
}

export function buildFlashcards(defs: Definition[], takeaways: KeyPoint[], keywords: string[], limit = 16): Flashcard[] {
  const cards: Flashcard[] = defs.map((d): Flashcard => ({ front: d.term, back: d.definition, kind: "definition", at: d.at }));
  const used = new Set(defs.map((d) => d.term.toLowerCase()));
  for (const t of takeaways) {
    if (cards.length >= limit) break;
    const kw = keywords.find((k) => !used.has(k.toLowerCase()) && cloze(t.text, k));
    if (kw) {
      used.add(kw.toLowerCase());
      cards.push({ front: cloze(t.text, kw)!, back: kw, kind: "cloze", at: t.at });
    }
  }
  return cards.slice(0, limit);
}

// ---------- main ----------

export function buildStudyNotes(segments: Segment[]): StudyNotes {
  const sentences = splitSentences(segments);
  const words = sentences.reduce((n, s) => n + s.words.length, 0);
  if (!sentences.length) return { ...EMPTY_NOTES };

  const stats = termStats(sentences);
  const scores = scoreSentences(sentences, stats);
  const keywords = extractKeywords(sentences);

  // Key takeaways: the strongest sentences, boosted when the speaker flags them ("the important thing…").
  const cueIdx = new Set(sentences.filter((s) => CUES.test(s.text) && s.words.length >= 5).map((s) => s.index));
  const takeawayScores = scores.map((sc, i) => (cueIdx.has(i) ? sc * 1.5 + 0.2 : sc));
  const takeawayCount = Math.max(2, Math.min(5, Math.round(sentences.length * 0.06)));
  const takeawaySentences = pickDiverse(sentences, takeawayScores, takeawayCount);
  const keyTakeaways = [...takeawaySentences].sort((a, b) => a.index - b.index).map((s) => ({ text: tidySentence(s.text), at: s.start }));

  // Summary: the next-best sentences (not repeating the takeaways), in the order they were said.
  const summaryCount = Math.max(3, Math.min(10, Math.round(sentences.length * 0.15)));
  const taken = new Set(takeawaySentences.map((s) => s.index));
  const summary = pickDiverse(sentences, scores, summaryCount, taken)
    .sort((a, b) => a.index - b.index)
    .map((s) => ({ text: tidySentence(s.text), at: s.start }));
  // Very short notes where nothing else scored: keep the opening sentences.
  if (!summary.length && !keyTakeaways.length) for (const s of sentences.slice(0, 3)) summary.push({ text: tidySentence(s.text), at: s.start });

  const best = scores.indexOf(Math.max(...scores));
  const tldr = tidySentence(sentences[best >= 0 && scores[best] > 0 ? best : 0].text);
  const actionItems = extractActions(sentences);
  const definitions = extractDefinitions(sentences);
  const flashcards = buildFlashcards(definitions, [...keyTakeaways, ...summary], keywords);

  return {
    version: 1,
    tldr,
    summary,
    keyTakeaways,
    actionItems,
    definitions,
    flashcards,
    keywords,
    suggestedTitle: suggestTitle(keywords, tldr),
    stats: { words, sentences: sentences.length, readingMinutes: Math.max(1, Math.round(words / 230)) },
  };
}

export function suggestTitle(keywords: string[], tldr: string): string {
  if (keywords.length >= 2) return titleCase(keywords.slice(0, 3).join(", ").replace(/, ([^,]*)$/, " & $1"));
  const words = tldr.split(/\s+/).slice(0, 8).join(" ");
  return words.replace(/[.,;:!?]+$/, "") || "Untitled note";
}
