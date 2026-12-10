import type { FilterId } from "../image/filters.ts";
import type { Quad } from "../image/geometry.ts";
import type { DocKind, Insights } from "../intel/classify.ts";

/** One recognised word, box in fractions of the processed page (0..1), for the cyan OCR overlay. */
export interface OcrWord {
  t: string;
  c: number; // confidence 0..100
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface PageMeta {
  id: string;
  width: number;
  height: number;
  filter: FilterId;
  rotation: number; // quarter turns clockwise, applied before the crop
  quad: Quad; // crop corners on the rotated original
  text?: string;
  confidence?: number;
  words?: OcrWord[];
}

/** Signature stamped on a page: strokes in a 0..1 box, placed by its centre and width (fractions of the page). */
export interface Stamp {
  page: number;
  cx: number;
  cy: number;
  w: number;
}

export interface Signature {
  /** SVG path in a viewBox of `width` × `height` (pad pixels), drawn as vector strokes in the PDF. */
  path: string;
  width: number;
  height: number;
  color: string;
}

export interface Expense {
  amount: number;
  currency: string | null;
  date: string | null;
  merchant: string | null;
  category: string;
}

export interface DocRecord {
  id: string;
  title: string;
  /** The title was made up by SnapDoc; it may be replaced with the merchant or contract name once the text is read. */
  titleAuto?: boolean;
  createdAt: number;
  updatedAt: number;
  pages: PageMeta[];
  /** Small JPEG data URL of page 1 for the vault list (kept on this device only). */
  thumb?: string;
  ocr: "none" | "running" | "done" | "error";
  ocrError?: string;
  /** Combined text of every page. */
  text: string;
  kind: DocKind;
  /** The user picked the kind by hand; don't re-classify. */
  kindLocked?: boolean;
  insights?: Insights;
  expense?: Expense | null;
  signature?: Signature;
  stamps?: Stamp[];
  tags?: string[];
  pinned?: boolean;
  syncedAt?: number;
  /** Came from another device via sync: text only, no images here. */
  remote?: boolean;
}

/** What sync sends (encrypted): text and analysis only. Never images, thumbnails or OCR word boxes. */
export type SyncedDoc = Omit<DocRecord, "thumb" | "syncedAt" | "remote" | "signature" | "stamps" | "pages"> & {
  pages: Omit<PageMeta, "words">[];
};

export type ImageSlot = "original" | "processed";
