// Text-only study notes that can leave the device. Shared by the browser (publish + share page), the Pages
// Functions (validation before anything touches D1) and the Node tests. Audio is never part of this format.

import type { ActionItem, Definition, Flashcard, KeyPoint } from "../notes/extract.ts";
import type { Segment } from "../transcript.ts";

export const SHARE_FORMAT = "echovault.notes";
/** Upper bound on the JSON after decompression. Keeps D1 rows and share links small. */
export const MAX_NOTES_JSON = 96 * 1024;
/** Upper bound on the compressed, base64url payload that travels in a request or a link. */
export const MAX_PACKED = 64 * 1024;

export interface SharedNotes {
  format: typeof SHARE_FORMAT;
  v: 1;
  title: string;
  createdAt: string;
  durationSec: number;
  tldr: string;
  summary: KeyPoint[];
  keyTakeaways: KeyPoint[];
  actionItems: ActionItem[];
  definitions: Definition[];
  flashcards: Flashcard[];
  keywords: string[];
  /** Only present when the author ticked "include transcript text". */
  transcript?: Segment[];
}

// ---------- validation ----------

const str = (v: unknown, max: number): string => {
  if (typeof v !== "string") throw new Error("expected text");
  return v.slice(0, max);
};
const num = (v: unknown): number => {
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0 || n > 86_400 * 2) throw new Error("bad number");
  return Math.round(n * 100) / 100;
};
const list = <T>(v: unknown, max: number, item: (x: Record<string, unknown>) => T): T[] => {
  if (v === undefined) return [];
  if (!Array.isArray(v)) throw new Error("expected list");
  return v.slice(0, max).map((x) => {
    if (!x || typeof x !== "object") throw new Error("bad item");
    return item(x as Record<string, unknown>);
  });
};
const point = (x: Record<string, unknown>): KeyPoint => ({ text: str(x.text, 600), at: num(x.at) });

/** Parses untrusted JSON into SharedNotes, trimming every field to a safe size. Throws on the wrong shape. */
export function parseSharedNotes(input: unknown): SharedNotes {
  if (!input || typeof input !== "object") throw new Error("Notes must be a JSON object");
  const o = input as Record<string, unknown>;
  if (o.format !== SHARE_FORMAT || o.v !== 1) throw new Error("Not EchoVault notes");
  const created = new Date(str(o.createdAt, 40));
  if (Number.isNaN(created.getTime())) throw new Error("Bad date");
  const notes: SharedNotes = {
    format: SHARE_FORMAT,
    v: 1,
    title: str(o.title, 140).trim() || "Untitled note",
    createdAt: created.toISOString(),
    durationSec: num(o.durationSec),
    tldr: str(o.tldr ?? "", 600),
    summary: list(o.summary, 20, point),
    keyTakeaways: list(o.keyTakeaways, 10, point),
    actionItems: list(o.actionItems, 30, (x) => {
      const a: ActionItem = point(x);
      if (x.owner !== undefined) a.owner = str(x.owner, 60);
      if (x.due !== undefined) a.due = str(x.due, 60);
      return a;
    }),
    definitions: list(o.definitions, 30, (x) => ({ term: str(x.term, 80), definition: str(x.definition, 600), at: num(x.at) })),
    flashcards: list(o.flashcards, 40, (x) => {
      const kind = x.kind === "definition" || x.kind === "cloze" || x.kind === "takeaway" ? x.kind : "takeaway";
      return { front: str(x.front, 600), back: str(x.back, 600), kind, at: num(x.at) };
    }),
    keywords: Array.isArray(o.keywords) ? o.keywords.slice(0, 20).map((k) => str(k, 60)) : [],
  };
  if (o.transcript !== undefined) {
    notes.transcript = list(o.transcript, 5000, (x) => ({ start: num(x.start), end: num(x.end), text: str(x.text, 2000) }));
  }
  return notes;
}

// ---------- compression (gzip + base64url, works in browsers, Workers and Node 18+) ----------

export function toBase64Url(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function fromBase64Url(s: string): Uint8Array {
  if (!/^[A-Za-z0-9_-]*$/.test(s)) throw new Error("Bad encoding");
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function pipe(bytes: Uint8Array, stream: CompressionStream | DecompressionStream, limit = Infinity): Promise<Uint8Array> {
  const reader = new Blob([bytes as BlobPart]).stream().pipeThrough(stream).getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > limit) {
      await reader.cancel();
      throw new Error("Notes are too large");
    }
    parts.push(value);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

export async function gzipText(text: string): Promise<Uint8Array> {
  return pipe(new TextEncoder().encode(text), new CompressionStream("gzip"));
}

/** Decompresses with a hard cap, so a tiny "zip bomb" can't blow up memory on the server. */
export async function gunzipText(bytes: Uint8Array, limit: number): Promise<string> {
  return new TextDecoder().decode(await pipe(bytes, new DecompressionStream("gzip"), limit));
}

export async function packNotes(notes: SharedNotes): Promise<string> {
  const json = JSON.stringify(notes);
  if (json.length > MAX_NOTES_JSON) throw new Error("These notes are too long to share. Untick “include transcript” and try again.");
  const packed = toBase64Url(await gzipText(json));
  if (packed.length > MAX_PACKED) throw new Error("These notes are too long to share.");
  return packed;
}

export async function unpackNotes(packed: string): Promise<SharedNotes> {
  if (packed.length > MAX_PACKED) throw new Error("Notes are too large");
  return parseSharedNotes(JSON.parse(await gunzipText(fromBase64Url(packed), MAX_NOTES_JSON)));
}

export function buildSharedNotes(
  s: { title: string; createdAt: number; durationSec: number; segments: Segment[]; notes?: import("../notes/extract.ts").StudyNotes },
  opts: { transcript?: boolean } = {},
): SharedNotes {
  const n = s.notes;
  const out: SharedNotes = {
    format: SHARE_FORMAT,
    v: 1,
    title: s.title,
    createdAt: new Date(s.createdAt).toISOString(),
    durationSec: Math.round(s.durationSec * 100) / 100,
    tldr: n?.tldr ?? "",
    summary: n?.summary ?? [],
    keyTakeaways: n?.keyTakeaways ?? [],
    actionItems: n?.actionItems ?? [],
    definitions: n?.definitions ?? [],
    flashcards: n?.flashcards ?? [],
    keywords: n?.keywords ?? [],
  };
  if (opts.transcript) out.transcript = s.segments;
  return parseSharedNotes(out);
}

/** Share IDs: "EV-" + 10 Crockford base32 characters (50 random bits), e.g. EV-7K2MQ9XRTA. */
export const NOTE_ID = /^EV-[0-9A-HJKMNP-TV-Z]{10}$/;
const CROCKFORD = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

export function newNoteId(random: (n: number) => Uint8Array = (n) => crypto.getRandomValues(new Uint8Array(n))): string {
  const bytes = random(10);
  let id = "EV-";
  for (const b of bytes) id += CROCKFORD[b & 31];
  return id;
}
