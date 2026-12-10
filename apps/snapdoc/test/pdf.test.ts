import assert from "node:assert/strict";
import { test } from "node:test";
import { deflateSync } from "node:zlib";
import { PDFDocument } from "pdf-lib";
import { buildPdf } from "../src/lib/pdf/build.ts";
import { signatureShape, strokeToPath } from "../src/lib/pdf/signature.ts";

/** Minimal valid RGB PNG, w × h, white. */
function png(w: number, h: number): Uint8Array {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (b: Uint8Array) => {
    let c = 0xffffffff;
    for (const x of b) c = crcTable[(c ^ x) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Uint8Array) => {
    const out = new Uint8Array(12 + data.length);
    const dv = new DataView(out.buffer);
    dv.setUint32(0, data.length);
    out.set(new TextEncoder().encode(type), 4);
    out.set(data, 8);
    dv.setUint32(8 + data.length, crc(out.subarray(4, 8 + data.length)));
    return out;
  };
  const ihdr = new Uint8Array(13);
  const dv = new DataView(ihdr.buffer);
  dv.setUint32(0, w);
  dv.setUint32(4, h);
  ihdr.set([8, 2, 0, 0, 0], 8);
  const raw = new Uint8Array(h * (1 + w * 3)).fill(255);
  for (let y = 0; y < h; y++) raw[y * (1 + w * 3)] = 0;
  const parts = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", new Uint8Array())];
  const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

const stroke = Array.from({ length: 30 }, (_, i) => ({ x: 20 + i * 8, y: 60 + Math.sin(i / 3) * 20, t: i * 12 }));

test("signature strokes become a cropped vector path", () => {
  const shape = signatureShape([stroke, [{ x: 300, y: 30, t: 0 }]])!;
  assert.ok(shape.width > 230 && shape.width < 320, `width ${shape.width}`);
  assert.ok(shape.height > 40 && shape.height < 120, `height ${shape.height}`);
  assert.match(shape.path, /^M[\d.]+ [\d.]+L/);
  assert.ok(shape.path.endsWith("Z"));
  assert.match(strokeToPath([{ x: 5, y: 5, t: 0 }]), /a/); // a tap is a dot
  assert.equal(signatureShape([]), null);
});

test("builds a multi-page PDF with a searchable text layer and a signature", async () => {
  const page = { bytes: png(60, 80), type: "image/png" as const, width: 600, height: 800, words: [{ t: "TOTAL", c: 95, x: 0.1, y: 0.1, w: 0.2, h: 0.03 }, { t: "KSh 935.00 – ✓", c: 90, x: 0.4, y: 0.1, w: 0.3, h: 0.03 }] };
  const sig = { ...signatureShape([stroke])!, color: "#0b1f66" };
  const bytes = await buildPdf([page, { ...page, words: [] }, { ...page, width: 800, height: 600 }], {
    title: "Naivas receipt",
    pageSize: "a4",
    signature: sig,
    stamps: [{ page: 1, cx: 0.7, cy: 0.86, w: 0.3 }],
    now: new Date(Date.UTC(2026, 11, 10)),
  });
  const pdf = await PDFDocument.load(bytes);
  assert.equal(pdf.getPageCount(), 3);
  assert.equal(pdf.getTitle(), "Naivas receipt");
  const [w, h] = [pdf.getPage(0).getWidth(), pdf.getPage(0).getHeight()];
  assert.deepEqual([Math.round(w), Math.round(h)], [595, 842]);
  assert.ok(pdf.getPage(2).getWidth() > pdf.getPage(2).getHeight(), "landscape scan gets a landscape page");
  const fit = await PDFDocument.load(await buildPdf([page], { title: "x", pageSize: "fit" }));
  assert.equal(Math.round(fit.getPage(0).getHeight()), 842);
  await assert.rejects(buildPdf([], { title: "x" }));
});
