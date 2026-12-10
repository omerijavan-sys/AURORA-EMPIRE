// Multi-page PDF assembly with pdf-lib, entirely in the browser. Each scanned page becomes one PDF page; an invisible
// OCR text layer makes the PDF searchable and copyable; a signature is stamped as vector shapes.

import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import type { OcrWord, Signature, Stamp } from "../vault/types.ts";

export type PageSize = "fit" | "a4" | "letter";

export interface PdfPageInput {
  bytes: Uint8Array;
  type: "image/jpeg" | "image/png";
  width: number;
  height: number;
  words?: OcrWord[];
}

export interface PdfOptions {
  title: string;
  pageSize?: PageSize;
  /** Adds the invisible OCR text layer (searchable PDF). Default true. */
  textLayer?: boolean;
  signature?: Signature;
  stamps?: Stamp[];
  now?: Date;
}

const SIZES: Record<Exclude<PageSize, "fit">, [number, number]> = { a4: [595.28, 841.89], letter: [612, 792] };

function hexToRgb(hex: string) {
  const m = hex.replace("#", "").match(/^([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i);
  return m ? rgb(parseInt(m[1], 16) / 255, parseInt(m[2], 16) / 255, parseInt(m[3], 16) / 255) : rgb(0.05, 0.1, 0.35);
}

/** Keeps characters the standard Helvetica font can encode (WinAnsi); others become "?". */
function winAnsi(s: string): string {
  return s.normalize("NFKC").replace(/[^\x20-\x7e -ÿ–—‘’“”•…€]/g, "?");
}

export async function buildPdf(pages: PdfPageInput[], opts: PdfOptions): Promise<Uint8Array> {
  if (!pages.length) throw new Error("Add at least one page");
  const pdf = await PDFDocument.create();
  const now = opts.now ?? new Date();
  pdf.setTitle(opts.title);
  pdf.setCreator("SnapDoc Studio");
  pdf.setProducer("SnapDoc Studio (pdf-lib, in your browser)");
  pdf.setCreationDate(now);
  pdf.setModificationDate(now);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const size = opts.pageSize ?? "fit";

  for (let i = 0; i < pages.length; i++) {
    const p = pages[i];
    const img = p.type === "image/png" ? await pdf.embedPng(p.bytes) : await pdf.embedJpg(p.bytes);
    let pw: number, ph: number, x: number, y: number, w: number, h: number;
    if (size === "fit") {
      // Long side = A4's long side, so pages print at a natural size.
      const s = 841.89 / Math.max(p.width, p.height);
      pw = w = p.width * s;
      ph = h = p.height * s;
      x = y = 0;
    } else {
      let [sw, sh] = SIZES[size];
      if (p.width > p.height) [sw, sh] = [sh, sw];
      const margin = 18;
      const s = Math.min((sw - 2 * margin) / p.width, (sh - 2 * margin) / p.height);
      pw = sw;
      ph = sh;
      w = p.width * s;
      h = p.height * s;
      x = (sw - w) / 2;
      y = (sh - h) / 2;
    }
    const page = pdf.addPage([pw, ph]);
    page.drawImage(img, { x, y, width: w, height: h });

    if (opts.textLayer !== false && p.words?.length) {
      for (const word of p.words) {
        const text = winAnsi(word.t);
        if (!text.trim()) continue;
        const bw = word.w * w;
        const bh = word.h * h;
        const unit = font.widthOfTextAtSize(text, 1) || 1;
        const fs = Math.max(1, Math.min(bh * 0.95, bw / unit));
        try {
          page.drawText(text, { x: x + word.x * w, y: y + h - (word.y + word.h) * h + bh * 0.2, size: fs, font, opacity: 0 });
        } catch {
          // Unencodable glyph: skip this word, keep the page.
        }
      }
    }

    if (opts.signature)
      for (const st of opts.stamps ?? []) {
        if (st.page !== i) continue;
        const sig = opts.signature;
        const sw = st.w * w;
        const scale = sw / sig.width;
        const sh = sig.height * scale;
        const left = x + st.cx * w - sw / 2;
        const top = y + h - st.cy * h + sh / 2; // PDF y of the signature's top edge
        page.drawSvgPath(sig.path, { x: left, y: top, scale, color: hexToRgb(sig.color), borderWidth: 0 });
      }
  }
  return pdf.save();
}
