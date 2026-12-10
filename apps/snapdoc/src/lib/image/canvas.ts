"use client";

// Browser glue between Blobs / video frames / canvases and the pure pixel pipeline.

import { applyFilter, rotateQuarter, type FilterId, type Img } from "./filters.ts";
import { downscale, isFullQuad, warpQuad, type Quad } from "./geometry.ts";

/** Working resolution: enough for sharp OCR of an A4 page, small enough to stay fast on phones. */
export const MAX_SIDE = 2200;

function canvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

function ctx2d(c: HTMLCanvasElement): CanvasRenderingContext2D {
  const ctx = c.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Canvas is unavailable in this browser");
  return ctx;
}

/** Decodes an image file (respecting EXIF orientation) into pixels, scaled to at most `maxSide`. */
export async function blobToImg(blob: Blob, maxSide = MAX_SIDE): Promise<Img> {
  let source: CanvasImageSource;
  let w: number;
  let h: number;
  try {
    const bmp = await createImageBitmap(blob, { imageOrientation: "from-image" });
    source = bmp;
    w = bmp.width;
    h = bmp.height;
  } catch {
    const url = URL.createObjectURL(blob);
    try {
      const el = new Image();
      el.src = url;
      await el.decode();
      source = el;
      w = el.naturalWidth;
      h = el.naturalHeight;
    } finally {
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
  }
  if (!w || !h) throw new Error("That file isn't an image SnapDoc can open");
  const s = Math.min(1, maxSide / Math.max(w, h));
  const c = canvas(Math.round(w * s), Math.round(h * s));
  const ctx = ctx2d(c);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(source, 0, 0, c.width, c.height);
  if ("close" in source) (source as ImageBitmap).close();
  return ctx.getImageData(0, 0, c.width, c.height);
}

/** Grabs the current camera frame at full sensor resolution (capped). */
export function videoToImg(video: HTMLVideoElement, maxSide = MAX_SIDE): Img {
  const s = Math.min(1, maxSide / Math.max(video.videoWidth, video.videoHeight));
  const c = canvas(Math.round(video.videoWidth * s), Math.round(video.videoHeight * s));
  const ctx = ctx2d(c);
  ctx.drawImage(video, 0, 0, c.width, c.height);
  return ctx.getImageData(0, 0, c.width, c.height);
}

export function imgToCanvas(img: Img, target?: HTMLCanvasElement): HTMLCanvasElement {
  const c = target ?? canvas(img.width, img.height);
  c.width = img.width;
  c.height = img.height;
  ctx2d(c).putImageData(new ImageData(new Uint8ClampedArray(img.data), img.width, img.height), 0, 0);
  return c;
}

export function canvasToBlob(c: HTMLCanvasElement, type = "image/jpeg", quality = 0.88): Promise<Blob> {
  return new Promise((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error("Couldn't encode the image"))), type, quality));
}

export const imgToBlob = (img: Img, type = "image/jpeg", quality = 0.88) => canvasToBlob(imgToCanvas(img), type, quality);

export async function imgToDataUrl(img: Img, maxSide: number, quality = 0.72): Promise<string> {
  return imgToCanvas(downscale(img, maxSide)).toDataURL("image/jpeg", quality);
}

export interface PageEdit {
  rotation: number;
  quad: Quad;
  filter: FilterId;
}

/** Full pipeline: rotate → perspective-crop → enhance. */
export function renderPage(original: Img, edit: PageEdit): Img {
  const rotated = rotateQuarter(original, edit.rotation);
  const cropped = isFullQuad(edit.quad) ? rotated : warpQuad(rotated, edit.quad);
  return applyFilter(cropped, edit.filter);
}

/** JPEG for every page: a cleaned B&W A4 scan is ~150–300 KB at q 0.82, far smaller than PNG. */
export function encodingFor(filter: FilterId): { type: "image/jpeg"; quality: number } {
  return { type: "image/jpeg", quality: filter === "magic" || filter === "gray" ? 0.82 : 0.86 };
}

/** Yields to the browser so progress UI can paint between heavy pixel passes. */
export const nextFrame = () => new Promise<void>((r) => requestAnimationFrame(() => setTimeout(r, 0)));
