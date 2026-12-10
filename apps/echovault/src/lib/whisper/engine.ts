"use client";

// Main-thread side of the Whisper engine: owns the worker, tracks the one-time model download, and turns a vault
// session's audio into timestamped segments plus study notes. Jobs keep running if the user switches screens.

import { useSyncExternalStore } from "react";
import { decodeTo16kMono } from "../audio/decode.ts";
import { SAMPLE_RATE, planWindows, rms } from "../audio/windows.ts";
import { buildStudyNotes } from "../notes/extract.ts";
import type { Segment } from "../transcript.ts";
import { vault } from "../vault/db.ts";
import { WHISPER_MODEL_ID, type Device, type WhisperEvent, type WhisperRequest } from "./protocol.ts";

export type EngineStatus =
  | { state: "idle" }
  | { state: "downloading"; loaded: number; total: number }
  | { state: "ready"; device: Device; dtype: string; fellBack: boolean }
  | { state: "error"; message: string };

export interface LiveJob {
  sessionId: string;
  phase: "decoding" | "queued" | "transcribing";
  window: number;
  windows: number;
  partial: string;
}

interface EngineSnapshot {
  status: EngineStatus;
  job: LiveJob | null;
  queue: string[];
}

const USED_KEY = "echovault.whisper.cached";
const SILENCE_RMS = 0.0035;

let worker: Worker | null = null;
let snap: EngineSnapshot = { status: { state: "idle" }, job: null, queue: [] };
const listeners = new Set<() => void>();
const jobs = new Map<string, { segments: Segment[]; windows: number; resolve: () => void; reject: (e: Error) => void; started: number }>();

function set(patch: Partial<EngineSnapshot>) {
  snap = { ...snap, ...patch };
  listeners.forEach((l) => l());
}

function onEvent(ev: WhisperEvent) {
  switch (ev.type) {
    case "download":
      set({ status: { state: "downloading", loaded: ev.loaded, total: ev.total } });
      break;
    case "ready":
      try {
        localStorage.setItem(USED_KEY, "1");
      } catch {}
      set({ status: { state: "ready", device: ev.device, dtype: ev.dtype, fellBack: ev.fellBack } });
      break;
    case "partial":
      if (snap.job?.sessionId === ev.id) set({ job: { ...snap.job, phase: "transcribing", window: ev.window, windows: ev.windows, partial: ev.text } });
      break;
    case "window": {
      const job = jobs.get(ev.id);
      if (!job) break;
      job.segments.push(...ev.segments);
      const progress = (ev.window + 1) / ev.windows;
      void vault.update(ev.id, { segments: [...job.segments], progress, status: "transcribing" });
      if (snap.job?.sessionId === ev.id) set({ job: { ...snap.job, phase: "transcribing", window: ev.window + 1, windows: ev.windows, partial: "" } });
      break;
    }
    case "done": {
      const job = jobs.get(ev.id);
      if (!job) break;
      jobs.delete(ev.id);
      const s = vault.get(ev.id);
      const notes = buildStudyNotes(job.segments);
      void vault
        .update(ev.id, {
          status: "done",
          progress: undefined,
          error: undefined,
          segments: job.segments,
          notes,
          engine: { device: ev.device, ms: ev.ms },
          checkedActions: undefined,
          ...(s && !s.titleEdited && notes.suggestedTitle ? { title: notes.suggestedTitle } : {}),
        })
        .then(job.resolve, job.reject);
      break;
    }
    case "cancelled": {
      const job = jobs.get(ev.id);
      jobs.delete(ev.id);
      void vault.update(ev.id, { status: "new", progress: undefined, segments: [] });
      job?.resolve();
      break;
    }
    case "error": {
      if (ev.id) {
        const job = jobs.get(ev.id);
        jobs.delete(ev.id);
        void vault.update(ev.id, { status: "error", error: friendly(ev.message), progress: undefined });
        job?.reject(new Error(ev.message));
      }
      set({ status: { state: "error", message: friendly(ev.message) } });
      break;
    }
  }
}

/** Network failures while fetching the model are the common case on a first run; say so plainly. */
function friendly(message: string): string {
  if (/failed to fetch|networkerror|load failed|could not locate file|unable to (?:get|load)/i.test(message) && !engine.cached())
    return "Couldn't download the Whisper model. The first run needs an internet connection (about 40–120 MB from huggingface.co and cdn.jsdelivr.net); after that it works offline.";
  return message;
}

function ensureWorker(): Worker {
  if (worker) return worker;
  worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
  worker.onmessage = (e: MessageEvent<WhisperEvent>) => onEvent(e.data);
  worker.onerror = (e) => set({ status: { state: "error", message: e.message || "The transcription engine crashed" } });
  return worker;
}

let chain: Promise<void> = Promise.resolve();
const skip = new Set<string>();

async function run(id: string) {
  const blob = await vault.audio(id);
  if (!blob) throw new Error("The audio for this session isn't on this device.");
  set({ job: { sessionId: id, phase: "decoding", window: 0, windows: 0, partial: "" } });
  await vault.update(id, { status: "transcribing", progress: 0, error: undefined, segments: [] });
  const { samples, durationSec } = await decodeTo16kMono(blob);
  const windows = planWindows(samples).map((w) => ({
    start: w.start / SAMPLE_RATE,
    end: w.end / SAMPLE_RATE,
    silent: rms(samples, w.start, w.end) < SILENCE_RMS,
  }));
  if (durationSec && Math.abs((vault.get(id)?.durationSec ?? 0) - durationSec) > 0.5) await vault.update(id, { durationSec });
  set({ job: { sessionId: id, phase: snap.status.state === "ready" ? "transcribing" : "queued", window: 0, windows: windows.length, partial: "" } });
  await new Promise<void>((resolve, reject) => {
    jobs.set(id, { segments: [], windows: windows.length, resolve, reject, started: Date.now() });
    ensureWorker().postMessage({ type: "transcribe", id, audio: samples, windows } satisfies WhisperRequest, [samples.buffer]);
  });
}

export const engine = {
  /** True once the model has been downloaded in this browser (it then loads from cache, even offline). */
  cached(): boolean {
    try {
      return localStorage.getItem(USED_KEY) === "1";
    } catch {
      return false;
    }
  },
  load() {
    if (snap.status.state === "downloading" || snap.status.state === "ready") return;
    set({ status: { state: "downloading", loaded: 0, total: 0 } });
    ensureWorker().postMessage({ type: "load" } satisfies WhisperRequest);
  },
  /** Queues a session; sessions are transcribed one at a time. */
  transcribe(id: string): Promise<void> {
    if (snap.queue.includes(id) || snap.job?.sessionId === id) return chain;
    if (snap.status.state === "idle" || snap.status.state === "error") engine.load();
    set({ queue: [...snap.queue, id] });
    const p = chain.then(async () => {
      set({ queue: snap.queue.filter((q) => q !== id) });
      if (skip.delete(id)) return;
      try {
        await run(id);
      } catch (err) {
        await vault.update(id, { status: "error", error: friendly((err as Error).message), progress: undefined });
      } finally {
        if (snap.job?.sessionId === id) set({ job: null });
      }
    });
    chain = p.catch(() => {});
    return p;
  },
  cancel(id: string) {
    if (snap.queue.includes(id)) {
      skip.add(id);
      set({ queue: snap.queue.filter((q) => q !== id) });
      return;
    }
    worker?.postMessage({ type: "cancel", id } satisfies WhisperRequest);
  },
  /** Deletes the cached model files from this browser. */
  async forget() {
    try {
      localStorage.removeItem(USED_KEY);
      const cache = await caches.open("transformers-cache");
      for (const req of await cache.keys()) if (req.url.includes(WHISPER_MODEL_ID)) await cache.delete(req);
    } catch {}
    worker?.terminate();
    worker = null;
    set({ status: { state: "idle" } });
  },
};

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

const SERVER: EngineSnapshot = { status: { state: "idle" }, job: null, queue: [] };
export function useEngine(): EngineSnapshot {
  return useSyncExternalStore(subscribe, () => snap, () => SERVER);
}
