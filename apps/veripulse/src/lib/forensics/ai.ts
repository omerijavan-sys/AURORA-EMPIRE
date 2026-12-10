"use client";

import { useSyncExternalStore } from "react";
import { AI_MODEL_ID, type AiDevice, type AiEvent, type AiRequest } from "./ai-protocol.ts";

export interface AiResult {
  probabilityAi: number;
  logit: number;
  ms: number;
  device: AiDevice;
}

export type AiStatus =
  | { state: "idle" }
  | { state: "loading"; loaded: number; total: number }
  | { state: "ready"; device: AiDevice; dtype: string; fellBack: boolean }
  | { state: "error"; message: string };

const USED_KEY = "veripulse.ai.downloaded";

let worker: Worker | null = null;
let status: AiStatus = { state: "idle" };
let nextId = 1;
const pending = new Map<number, { resolve: (r: AiResult) => void; reject: (e: Error) => void }>();
const listeners = new Set<() => void>();

function setStatus(s: AiStatus) {
  status = s;
  listeners.forEach((l) => l());
}

function ensureWorker(): Worker {
  if (worker) return worker;
  worker = new Worker(new URL("./ai.worker.ts", import.meta.url), { type: "module" });
  worker.onmessage = (e: MessageEvent<AiEvent>) => {
    const ev = e.data;
    if (ev.type === "progress") setStatus({ state: "loading", loaded: ev.loaded, total: ev.total });
    else if (ev.type === "ready") {
      try {
        localStorage.setItem(USED_KEY, "1");
      } catch {}
      setStatus({ state: "ready", device: ev.device, dtype: ev.dtype, fellBack: ev.fellBack });
    } else if (ev.type === "result") {
      pending.get(ev.id)?.resolve(ev);
      pending.delete(ev.id);
    } else if (ev.type === "error") {
      if (ev.id !== undefined) {
        pending.get(ev.id)?.reject(new Error(ev.message));
        pending.delete(ev.id);
      }
      setStatus({ state: "error", message: ev.message });
    }
  };
  worker.onerror = (e) => setStatus({ state: "error", message: e.message || "The AI worker crashed" });
  return worker;
}

export const localAi = {
  /** True once the model has been downloaded in this browser, so it can run without asking again. */
  previouslyDownloaded(): boolean {
    try {
      return localStorage.getItem(USED_KEY) === "1";
    } catch {
      return false;
    }
  },
  load() {
    if (status.state === "loading" || status.state === "ready") return;
    setStatus({ state: "loading", loaded: 0, total: 0 });
    ensureWorker().postMessage({ type: "load" } satisfies AiRequest);
  },
  classify(image: Blob): Promise<AiResult> {
    if (status.state === "idle" || status.state === "error") setStatus({ state: "loading", loaded: 0, total: 0 });
    const id = nextId++;
    const w = ensureWorker();
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject });
      w.postMessage({ type: "classify", id, image } satisfies AiRequest);
    });
  },
  async forget() {
    try {
      localStorage.removeItem(USED_KEY);
      const cache = await caches.open("transformers-cache");
      for (const req of await cache.keys()) if (req.url.includes(AI_MODEL_ID)) await cache.delete(req);
    } catch {}
  },
};

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function useAiStatus(): AiStatus {
  return useSyncExternalStore(subscribe, () => status, () => status);
}
