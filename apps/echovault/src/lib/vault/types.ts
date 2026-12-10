import type { StudyNotes } from "../notes/extract.ts";
import type { Segment } from "../transcript.ts";

export type SessionSource = "recording" | "upload" | "synced";
export type SessionStatus = "new" | "transcribing" | "done" | "error";

export interface ShareInfo {
  id: string;
  url: string;
  /** cloud = published to D1; local = this browser only, notes ride inside the link's #fragment. */
  source: "cloud" | "local";
  at: number;
  /** Lets this browser unpublish a cloud share. Never leaves the device except to delete. */
  deleteToken?: string;
}

/** One recording or uploaded file. The audio itself lives in a separate store, so listing sessions stays light. */
export interface Session {
  id: string;
  title: string;
  /** True once the user renamed it, so a fresh transcript no longer replaces the title. */
  titleEdited?: boolean;
  createdAt: number;
  updatedAt: number;
  durationSec: number;
  source: SessionSource;
  fileName?: string;
  mimeType?: string;
  audioBytes?: number;
  hasAudio: boolean;
  status: SessionStatus;
  /** 0–1 while transcribing. */
  progress?: number;
  error?: string;
  engine?: { device: string; ms: number };
  segments: Segment[];
  notes?: StudyNotes;
  /** Indexes of action items the user ticked off. */
  checkedActions?: number[];
  share?: ShareInfo;
  syncedAt?: number;
}

export function sessionSearchText(s: Pick<Session, "title" | "segments" | "notes">): string {
  const parts = [s.title, ...s.segments.map((x) => x.text)];
  if (s.notes) parts.push(...s.notes.keywords, ...s.notes.definitions.map((d) => d.term));
  return parts.join(" ").toLowerCase();
}

/** All query words must appear somewhere in the session (title, transcript, keywords or defined terms). */
export function matchesQuery(s: Pick<Session, "title" | "segments" | "notes">, query: string): boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const hay = sessionSearchText(s);
  return words.every((w) => hay.includes(w));
}

/** A short excerpt around the first query match, for search results. */
export function snippet(s: Pick<Session, "segments">, query: string, radius = 70): string | null {
  const word = query.toLowerCase().split(/\s+/).filter(Boolean)[0];
  if (!word) return null;
  const text = s.segments.map((x) => x.text).join(" ");
  const at = text.toLowerCase().indexOf(word);
  if (at < 0) return null;
  const from = Math.max(0, at - radius);
  const to = Math.min(text.length, at + word.length + radius);
  return `${from > 0 ? "…" : ""}${text.slice(from, to).trim()}${to < text.length ? "…" : ""}`;
}
