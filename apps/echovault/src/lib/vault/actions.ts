"use client";

import { probeDuration } from "../audio/decode.ts";
import { recordDeletion } from "../sync/client.ts";
import { engine } from "../whisper/engine.ts";
import { vault } from "./db.ts";
import type { Session, SessionSource } from "./types.ts";

export const ACCEPTED_AUDIO = ".mp3,.wav,.m4a,.webm,.ogg,.oga,.opus,.aac,.flac,.mp4,audio/*";
export const MAX_FILE_BYTES = 500 * 1024 * 1024;

const EXT = /\.(mp3|wav|m4a|webm|ogg|oga|opus|aac|flac|mp4)$/i;

export function isAudioFile(f: File): boolean {
  return f.type.startsWith("audio/") || EXT.test(f.name) || f.type === "video/webm" || f.type === "video/mp4";
}

function defaultTitle(source: SessionSource, fileName?: string): string {
  if (fileName) return fileName.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim() || "Audio file";
  const d = new Date();
  const part = d.getHours() < 12 ? "Morning" : d.getHours() < 17 ? "Afternoon" : "Evening";
  return `${part} ${source === "recording" ? "recording" : "note"} · ${d.toLocaleDateString(undefined, { month: "short", day: "numeric" })}`;
}

/** Saves audio to the vault (IndexedDB, this device only) and queues local transcription. Returns the session id. */
export async function addAudio(blob: Blob, opts: { source: SessionSource; fileName?: string; mimeType?: string; durationSec?: number; autoTranscribe?: boolean }): Promise<string> {
  if (blob.size > MAX_FILE_BYTES) throw new Error("That file is larger than 500 MB. Trim it or split it first.");
  const id = crypto.randomUUID();
  const durationSec = opts.durationSec || (await probeDuration(blob));
  const now = Date.now();
  const session: Session = {
    id,
    title: defaultTitle(opts.source, opts.fileName),
    createdAt: now,
    updatedAt: now,
    durationSec,
    source: opts.source,
    fileName: opts.fileName,
    mimeType: opts.mimeType || blob.type || undefined,
    audioBytes: blob.size,
    hasAudio: true,
    status: "new",
    segments: [],
  };
  await vault.create(session, blob);
  void vault.persist();
  if (opts.autoTranscribe !== false) void engine.transcribe(id);
  return id;
}

export async function deleteSession(id: string) {
  engine.cancel(id);
  await vault.remove(id);
  recordDeletion(id);
}
