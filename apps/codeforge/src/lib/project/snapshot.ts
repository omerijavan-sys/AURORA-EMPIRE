// The shareable form of a project. Used by the browser (publish, share links, remix), by the Pages Functions
// (validation before anything touches D1) and by the Node tests. Pure TS, no browser or Cloudflare APIs.

import { MAX_FILES, cleanPath } from "./paths.ts";
import type { Project, ProjectFile, Runtime } from "./types.ts";

export const SNAPSHOT_FORMAT = "codeforge.snapshot";
/** Hard cap on a published snapshot: the UTF-8 size of its canonical JSON. */
export const MAX_SNAPSHOT_BYTES = 16 * 1024;
export const MAX_TITLE = 80;

export interface Snapshot {
  format: typeof SNAPSHOT_FORMAT;
  v: 1;
  title: string;
  runtime: Runtime;
  files: ProjectFile[];
}

export function snapshotOf(project: Pick<Project, "title" | "runtime" | "files">): Snapshot {
  return {
    format: SNAPSHOT_FORMAT,
    v: 1,
    title: project.title.trim().slice(0, MAX_TITLE) || "Untitled",
    runtime: project.runtime,
    files: project.files.map((f) => ({ path: f.path, content: f.content })),
  };
}

/** Parses untrusted input into a Snapshot. Throws a readable error on anything off-shape; never trims code silently. */
export function parseSnapshot(input: unknown): Snapshot {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new Error("Snapshot must be a JSON object");
  const o = input as Record<string, unknown>;
  if (o.format !== SNAPSHOT_FORMAT || o.v !== 1) throw new Error("Not a CodeForge snapshot");
  if (o.runtime !== "web" && o.runtime !== "python") throw new Error("Unknown runtime");
  if (typeof o.title !== "string") throw new Error("Missing title");
  if (!Array.isArray(o.files) || o.files.length === 0) throw new Error("A snapshot needs at least one file");
  if (o.files.length > MAX_FILES) throw new Error(`At most ${MAX_FILES} files`);
  const seen = new Set<string>();
  const files = o.files.map((f: unknown) => {
    if (!f || typeof f !== "object") throw new Error("Bad file entry");
    const { path, content } = f as Record<string, unknown>;
    if (typeof path !== "string" || typeof content !== "string") throw new Error("Bad file entry");
    const clean = cleanPath(path);
    if (!clean || clean !== path) throw new Error(`Bad file path: ${path.slice(0, 100)}`);
    if (seen.has(clean)) throw new Error(`Duplicate file: ${clean}`);
    seen.add(clean);
    return { path: clean, content };
  });
  return { format: SNAPSHOT_FORMAT, v: 1, title: o.title.trim().slice(0, MAX_TITLE) || "Untitled", runtime: o.runtime, files };
}

export function serializeSnapshot(s: Snapshot): string {
  return JSON.stringify(s);
}

export function utf8Bytes(text: string): number {
  return new TextEncoder().encode(text).length;
}

/** Size that counts against MAX_SNAPSHOT_BYTES. */
export function snapshotBytes(s: Snapshot): number {
  return utf8Bytes(serializeSnapshot(s));
}

// ---------- short IDs ----------

const ALPHABET = "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O/1/l/I lookalikes
export const SANDBOX_ID = /^[a-km-zA-HJ-NP-Z2-9]{8}$/;

/** 8 characters from a 56-letter alphabet: ~46 bits, plenty for a free tier with rate limits. */
export function newSandboxId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  let id = "";
  for (const b of bytes) {
    if (b >= 224) continue; // 224 = 56 × 4: reject to keep the distribution uniform
    id += ALPHABET[b % 56];
    if (id.length === 8) return id;
  }
  return newSandboxId();
}

export function toBase64Url(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
