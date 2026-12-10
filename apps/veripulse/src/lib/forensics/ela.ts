"use client";

import { computeEla, type ElaStats } from "./ela-core.ts";

export interface ElaRequest {
  id: number;
  file: Blob;
  quality: number;
  maxPixels: number;
}

export type ElaResponse =
  | { id: number; ok: true; stats: ElaStats; diff: ArrayBuffer; downscaled: boolean }
  | { id: number; ok: false; error: string };

export interface ElaResult {
  stats: ElaStats;
  /** Raw |difference| image (unamplified). Amplify when displaying. */
  diff: ImageData;
  quality: number;
  downscaled: boolean;
  ranIn: "worker" | "main thread";
}

export const ELA_QUALITY = 0.9;
const MAX_PIXELS = 16_000_000;

let worker: Worker | null = null;
let nextId = 1;

function canUseWorker() {
  return typeof Worker !== "undefined" && typeof OffscreenCanvas !== "undefined" && "convertToBlob" in OffscreenCanvas.prototype;
}

function viaWorker(file: Blob, quality: number): Promise<ElaResult> {
  worker ??= new Worker(new URL("./ela.worker.ts", import.meta.url), { type: "module" });
  const w = worker;
  const id = nextId++;
  return new Promise((resolve, reject) => {
    const onMessage = (e: MessageEvent<ElaResponse>) => {
      if (e.data.id !== id) return;
      w.removeEventListener("message", onMessage);
      if (!e.data.ok) return reject(new Error(e.data.error));
      const { stats, diff, downscaled } = e.data;
      resolve({ stats, diff: new ImageData(new Uint8ClampedArray(diff), stats.width, stats.height), quality, downscaled, ranIn: "worker" });
    };
    w.addEventListener("message", onMessage);
    w.postMessage({ id, file, quality, maxPixels: MAX_PIXELS } satisfies ElaRequest);
  });
}

/** Fallback for browsers without OffscreenCanvas: same maths, on the main thread after yielding a frame. */
async function viaMainThread(file: Blob, quality: number): Promise<ElaResult> {
  await new Promise((r) => setTimeout(r, 30));
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, Math.sqrt(MAX_PIXELS / (bitmap.width * bitmap.height)));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const paint = (src: CanvasImageSource) => {
    const c = document.createElement("canvas");
    c.width = width;
    c.height = height;
    const ctx = c.getContext("2d", { willReadFrequently: true })!;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(src, 0, 0, width, height);
    return { c, data: ctx.getImageData(0, 0, width, height) };
  };
  const original = paint(bitmap);
  bitmap.close();
  const jpeg = await new Promise<Blob>((res, rej) => original.c.toBlob((b) => (b ? res(b) : rej(new Error("JPEG encode failed"))), "image/jpeg", quality));
  const reBitmap = await createImageBitmap(jpeg);
  const re = paint(reBitmap);
  reBitmap.close();
  const stats = computeEla(original.data.data, re.data.data, width, height, re.data.data);
  return { stats, diff: re.data, quality, downscaled: scale < 1, ranIn: "main thread" };
}

export async function runEla(file: Blob, quality = ELA_QUALITY): Promise<ElaResult> {
  if (canUseWorker()) {
    try {
      return await viaWorker(file, quality);
    } catch (err) {
      // A decode error is real; anything else (worker blocked, missing API) gets the fallback.
      if (/decode|source image/i.test((err as Error).message)) throw err;
    }
  }
  return viaMainThread(file, quality);
}
