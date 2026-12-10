"use client";

// "Share Notes": publishes text-only study notes to Cloudflare D1 via /api/notes. When the API isn't there
// (next dev, a plain static host, offline), it falls back to this browser's localStorage and puts the compressed
// notes inside the link's #fragment, which browsers never send to any server.

import type { Session, ShareInfo } from "../vault/types.ts";
import { NOTE_ID, buildSharedNotes, newNoteId, packNotes, unpackNotes, type SharedNotes } from "./codec.ts";

const LOCAL_KEY = "echovault.shared.v1";
const base = () => process.env.NEXT_PUBLIC_BASE_PATH ?? "";

function readLocal(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(LOCAL_KEY) ?? "{}") as Record<string, string>;
  } catch {
    return {};
  }
}

function writeLocal(map: Record<string, string>) {
  try {
    localStorage.setItem(LOCAL_KEY, JSON.stringify(map));
  } catch {}
}

/** Errors the API reports on purpose (rate limit, invalid notes) are shown; "no API here" errors trigger the fallback. */
class ApiError extends Error {}

export async function publishNotes(session: Session, opts: { transcript: boolean }): Promise<ShareInfo> {
  const notes = buildSharedNotes(session, opts);
  const packed = await packNotes(notes);
  const origin = window.location.origin;
  try {
    const res = await fetch(`${base()}/api/notes`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ data: packed }),
    });
    const ctype = res.headers.get("content-type") ?? "";
    if (ctype.includes("application/json")) {
      const body = (await res.json()) as { id?: string; deleteToken?: string; error?: string };
      if (res.ok && body.id) return { id: body.id, url: `${origin}${base()}/notes/${body.id}/`, source: "cloud", at: Date.now(), deleteToken: body.deleteToken };
      if (res.status === 429 || res.status === 400 || res.status === 413) throw new ApiError(body.error ?? "Sharing failed");
    }
  } catch (err) {
    if (err instanceof ApiError) throw err;
  }
  const id = newNoteId();
  writeLocal({ ...readLocal(), [id]: packed });
  return { id, url: `${origin}${base()}/notes/?id=${id}#d=${packed}`, source: "local", at: Date.now() };
}

export async function unpublishNotes(share: ShareInfo): Promise<void> {
  if (share.source === "local") {
    const map = readLocal();
    delete map[share.id];
    writeLocal(map);
    return;
  }
  const res = await fetch(`${base()}/api/notes/${share.id}`, { method: "DELETE", headers: { authorization: `Bearer ${share.deleteToken ?? ""}` } });
  if (!res.ok && res.status !== 404) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error ?? "Couldn't unshare these notes");
  }
}

export interface LoadedNotes {
  id: string | null;
  notes: SharedNotes;
  source: "cloud" | "link" | "local";
  views?: number;
}

/** For the public /notes page: notes in the #fragment win (they're self-contained), then D1, then localStorage. */
export async function loadSharedNotes(id: string | null, hash: string): Promise<LoadedNotes> {
  const packed = new URLSearchParams(hash.replace(/^#/, "")).get("d");
  if (packed) return { id, notes: await unpackNotes(packed), source: "link" };
  if (!id || !NOTE_ID.test(id.toUpperCase())) throw new Error("This link is missing its note ID.");
  const clean = id.toUpperCase();
  let apiError: string | null = null;
  try {
    const res = await fetch(`${base()}/api/notes/${clean}`);
    if ((res.headers.get("content-type") ?? "").includes("application/json")) {
      const body = (await res.json()) as { data?: string; views?: number; error?: string };
      if (res.ok && body.data) return { id: clean, notes: await unpackNotes(body.data), source: "cloud", views: body.views };
      apiError = body.error ?? null;
    }
  } catch {}
  const local = readLocal()[clean];
  if (local) return { id: clean, notes: await unpackNotes(local), source: "local" };
  throw new Error(apiError ?? "These notes weren't found. They may have been unshared, or the link is incomplete.");
}
