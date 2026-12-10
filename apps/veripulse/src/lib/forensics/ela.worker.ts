/// <reference lib="webworker" />
import { computeEla } from "./ela-core.ts";
import type { ElaRequest, ElaResponse } from "./ela.ts";

declare const self: DedicatedWorkerGlobalScope;

async function draw(source: ImageBitmap, width: number, height: number) {
  const canvas = new OffscreenCanvas(width, height);
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(source, 0, 0, width, height);
  return { canvas, data: ctx.getImageData(0, 0, width, height) };
}

self.onmessage = async (e: MessageEvent<ElaRequest>) => {
  const { id, file, quality, maxPixels } = e.data;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, Math.sqrt(maxPixels / (bitmap.width * bitmap.height)));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const original = await draw(bitmap, width, height);
    bitmap.close();

    const jpeg = await original.canvas.convertToBlob({ type: "image/jpeg", quality });
    const reBitmap = await createImageBitmap(jpeg);
    const re = await draw(reBitmap, width, height);
    reBitmap.close();

    const diff = re.data.data; // reuse the buffer
    const stats = computeEla(original.data.data, re.data.data, width, height, diff);
    const msg: ElaResponse = { id, ok: true, stats, diff: diff.buffer as ArrayBuffer, downscaled: scale < 1 };
    self.postMessage(msg, [msg.diff]);
  } catch (err) {
    const msg: ElaResponse = { id, ok: false, error: (err as Error)?.message || "ELA failed" };
    self.postMessage(msg);
  }
};
