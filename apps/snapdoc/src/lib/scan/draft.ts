"use client";

import { newId } from "../bytes.ts";
import { MAX_SIDE, blobToImg, imgToBlob } from "../image/canvas.ts";
import type { FilterId, Img } from "../image/filters.ts";
import { FULL_QUAD, detectDocument, downscale } from "../image/geometry.ts";
import type { DraftPage } from "./actions.ts";

export const PREVIEW_SIDE = 1100;
const FILTER_KEY = "snapdoc.defaultFilter";

export function defaultFilter(): FilterId {
  try {
    const f = localStorage.getItem(FILTER_KEY);
    if (f === "magic" || f === "gray" || f === "color" || f === "original") return f;
  } catch {}
  return "magic";
}
export function rememberFilter(f: FilterId) {
  try {
    localStorage.setItem(FILTER_KEY, f);
  } catch {}
}

/** Builds a draft page from pixels: finds the page edges, keeps a compressed original and a small preview. */
export async function draftFromImg(img: Img, blob?: Blob): Promise<DraftPage> {
  const preview = downscale(img, PREVIEW_SIDE);
  const det = detectDocument(preview);
  return {
    id: newId("p_"),
    blob: blob ?? (await imgToBlob(img, "image/jpeg", 0.92)),
    preview,
    edit: { rotation: 0, quad: det.confidence >= 0.25 ? det.quad : FULL_QUAD, filter: defaultFilter() },
  };
}

export async function draftFromFile(file: Blob): Promise<DraftPage> {
  if (!/^image\//.test(file.type) && file.type !== "") throw new Error(`${(file as File).name ?? "That file"} isn't an image`);
  const img = await blobToImg(file, MAX_SIDE);
  return draftFromImg(img);
}
