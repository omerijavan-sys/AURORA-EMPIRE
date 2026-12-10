"use client";

// In-browser OCR with tesseract.js. Only the small tesseract.js API is bundled. Its web worker, the WASM core
// (~3–5 MB) and the English model (~3 MB, "best_int" LSTM) load from jsDelivr, pinned to exact versions, on first use;
// tesseract.js keeps the model in IndexedDB and the service worker caches the rest, so later scans work offline.
// Images are processed inside the worker on this device and never uploaded.

import type { OcrWord } from "../vault/types.ts";

export const TESSERACT_VERSION = "7.0.0";
export const CDN = {
  worker: `https://cdn.jsdelivr.net/npm/tesseract.js@${TESSERACT_VERSION}/dist/worker.min.js`,
  core: `https://cdn.jsdelivr.net/npm/tesseract.js-core@${TESSERACT_VERSION}`,
  lang: "https://cdn.jsdelivr.net/npm/@tesseract.js-data/eng@1.0.0/4.0.0_best_int",
};

export interface OcrProgress {
  stage: "loading" | "recognizing" | "done";
  label: string;
  /** 0..1 for the current page */
  progress: number;
}

export interface OcrResult {
  text: string;
  confidence: number;
  words: OcrWord[];
}

type TWorker = import("tesseract.js").Worker;
let workerPromise: Promise<TWorker> | null = null;
let onProgress: ((p: OcrProgress) => void) | null = null;
let queue: Promise<unknown> = Promise.resolve();

const LABELS: Record<string, string> = {
  "loading tesseract core": "Loading the OCR engine",
  "initializing tesseract": "Starting the OCR engine",
  "loading language traineddata": "Loading the English model",
  "loading language traineddata (from cache)": "Loading the English model",
  "initializing api": "Getting ready",
  "recognizing text": "Reading text",
};

function getWorker(): Promise<TWorker> {
  workerPromise ??= (async () => {
    const { createWorker, OEM } = await import("tesseract.js");
    return createWorker("eng", OEM.LSTM_ONLY, {
      workerPath: CDN.worker,
      corePath: CDN.core,
      langPath: CDN.lang,
      logger: (m: { status: string; progress: number }) => {
        const recognizing = m.status === "recognizing text";
        onProgress?.({ stage: recognizing ? "recognizing" : "loading", label: LABELS[m.status] ?? m.status, progress: m.progress ?? 0 });
      },
      errorHandler: () => {},
    });
  })();
  workerPromise.catch(() => (workerPromise = null));
  return workerPromise;
}

/** Warms up the engine (downloads the model) without recognising anything. */
export function preloadOcr(): Promise<void> {
  return getWorker().then(() => undefined);
}

interface TBbox {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
interface TWord {
  text: string;
  confidence: number;
  bbox: TBbox;
}
interface TBlock {
  paragraphs?: { lines?: { words?: TWord[] }[] }[];
}

/** Recognises one image. Calls are queued, so pages are read one at a time on one worker. */
export function recognize(image: Blob | HTMLCanvasElement, size: { width: number; height: number }, progress?: (p: OcrProgress) => void): Promise<OcrResult> {
  const run = async (): Promise<OcrResult> => {
    onProgress = progress ?? null;
    try {
      const worker = await getWorker();
      progress?.({ stage: "recognizing", label: "Reading text", progress: 0 });
      const { data } = await worker.recognize(image, {}, { text: true, blocks: true });
      const words: OcrWord[] = [];
      for (const b of (data.blocks ?? []) as TBlock[])
        for (const p of b.paragraphs ?? [])
          for (const l of p.lines ?? [])
            for (const w of l.words ?? []) {
              if (!w.text?.trim()) continue;
              words.push({
                t: w.text,
                c: Math.round(w.confidence),
                x: w.bbox.x0 / size.width,
                y: w.bbox.y0 / size.height,
                w: (w.bbox.x1 - w.bbox.x0) / size.width,
                h: (w.bbox.y1 - w.bbox.y0) / size.height,
              });
            }
      progress?.({ stage: "done", label: "Done", progress: 1 });
      return { text: (data.text ?? "").replace(/\n{3,}/g, "\n\n").trim(), confidence: Math.round(data.confidence ?? 0), words };
    } finally {
      onProgress = null;
    }
  };
  const next = queue.then(run, run);
  queue = next.catch(() => undefined);
  return next;
}

export function ocrErrorMessage(err: unknown): string {
  const msg = String((err as Error)?.message ?? err);
  if (/fetch|network|load|importScripts|NetworkError/i.test(msg))
    return "Couldn't download the OCR engine. Connect to the internet once so SnapDoc can save it for offline use.";
  return msg;
}
