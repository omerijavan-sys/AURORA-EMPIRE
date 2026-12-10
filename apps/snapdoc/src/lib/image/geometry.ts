// Corner/crop geometry: perspective warp of a 4-point quad to a flat rectangle, and automatic page-edge detection.
// Pure TS on RGBA buffers.

import { blank, boxBlur, luminance, type Img } from "./filters.ts";

export interface Pt {
  x: number;
  y: number;
}
/** Corners in order: top-left, top-right, bottom-right, bottom-left. Coordinates are fractions of width/height (0..1). */
export type Quad = [Pt, Pt, Pt, Pt];

export const FULL_QUAD: Quad = [
  { x: 0, y: 0 },
  { x: 1, y: 0 },
  { x: 1, y: 1 },
  { x: 0, y: 1 },
];

export function isFullQuad(q: Quad, eps = 0.002): boolean {
  return q.every((p, i) => Math.abs(p.x - FULL_QUAD[i].x) < eps && Math.abs(p.y - FULL_QUAD[i].y) < eps);
}

const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);

/** Sorts 4 arbitrary points into TL, TR, BR, BL. */
export function orderQuad(pts: Pt[]): Quad {
  const bySum = [...pts].sort((a, b) => a.x + a.y - (b.x + b.y));
  const byDiff = [...pts].sort((a, b) => a.x - a.y - (b.x - b.y));
  return [bySum[0], byDiff[3], bySum[3], byDiff[0]];
}

/** Output size that keeps the page's real proportions (longest opposite edges). */
export function quadSize(q: Quad, width: number, height: number): { width: number; height: number } {
  const px = q.map((p) => ({ x: p.x * width, y: p.y * height }));
  const w = Math.max(dist(px[0], px[1]), dist(px[3], px[2]));
  const h = Math.max(dist(px[0], px[3]), dist(px[1], px[2]));
  return { width: Math.max(8, Math.round(w)), height: Math.max(8, Math.round(h)) };
}

/** Solves the 3×3 homography mapping the unit square's corners (0,0),(1,0),(1,1),(0,1) onto the quad (pixels). */
export function squareToQuad(q: Pt[]): number[] {
  const [p0, p1, p2, p3] = q;
  const dx1 = p1.x - p2.x;
  const dx2 = p3.x - p2.x;
  const dy1 = p1.y - p2.y;
  const dy2 = p3.y - p2.y;
  const sx = p0.x - p1.x + p2.x - p3.x;
  const sy = p0.y - p1.y + p2.y - p3.y;
  let g = 0;
  let h = 0;
  if (Math.abs(sx) > 1e-9 || Math.abs(sy) > 1e-9) {
    const den = dx1 * dy2 - dx2 * dy1;
    g = (sx * dy2 - dx2 * sy) / den;
    h = (dx1 * sy - sx * dy1) / den;
  }
  return [p1.x - p0.x + g * p1.x, p3.x - p0.x + h * p3.x, p0.x, p1.y - p0.y + g * p1.y, p3.y - p0.y + h * p3.y, p0.y, g, h, 1];
}

/** Perspective-corrects the quad region of `img` into a flat outW × outH image with bilinear sampling. */
export function warpQuad(img: Img, quad: Quad, outW?: number, outH?: number): Img {
  const size = quadSize(quad, img.width, img.height);
  const W = outW ?? size.width;
  const H = outH ?? size.height;
  const m = squareToQuad(quad.map((p) => ({ x: p.x * img.width - 0.5, y: p.y * img.height - 0.5 })));
  const out = blank(W, H);
  const { data, width, height } = img;
  for (let y = 0; y < H; y++) {
    const v = (y + 0.5) / H;
    for (let x = 0; x < W; x++) {
      const u = (x + 0.5) / W;
      const z = m[6] * u + m[7] * v + m[8];
      const sx = (m[0] * u + m[1] * v + m[2]) / z;
      const sy = (m[3] * u + m[4] * v + m[5]) / z;
      const x0 = Math.max(0, Math.min(width - 1, Math.floor(sx)));
      const y0 = Math.max(0, Math.min(height - 1, Math.floor(sy)));
      const x1 = Math.min(width - 1, x0 + 1);
      const y1 = Math.min(height - 1, y0 + 1);
      const tx = Math.max(0, Math.min(1, sx - x0));
      const ty = Math.max(0, Math.min(1, sy - y0));
      const d = (y * W + x) * 4;
      for (let c = 0; c < 4; c++) {
        const a = data[(y0 * width + x0) * 4 + c] * (1 - tx) + data[(y0 * width + x1) * 4 + c] * tx;
        const b = data[(y1 * width + x0) * 4 + c] * (1 - tx) + data[(y1 * width + x1) * 4 + c] * tx;
        out.data[d + c] = a * (1 - ty) + b * ty;
      }
    }
  }
  return out;
}

/** Nearest-neighbour-ish area downscale so detection always runs on a small image. */
export function downscale(img: Img, maxSide: number): Img {
  const s = Math.max(img.width, img.height) / maxSide;
  if (s <= 1) return img;
  const W = Math.max(1, Math.round(img.width / s));
  const H = Math.max(1, Math.round(img.height / s));
  const out = blank(W, H);
  for (let y = 0; y < H; y++) {
    const sy0 = Math.floor(y * s);
    const sy1 = Math.min(img.height, Math.max(sy0 + 1, Math.floor((y + 1) * s)));
    for (let x = 0; x < W; x++) {
      const sx0 = Math.floor(x * s);
      const sx1 = Math.min(img.width, Math.max(sx0 + 1, Math.floor((x + 1) * s)));
      let r = 0, g = 0, b = 0, n = 0;
      for (let yy = sy0; yy < sy1; yy++)
        for (let xx = sx0; xx < sx1; xx++) {
          const i = (yy * img.width + xx) * 4;
          r += img.data[i];
          g += img.data[i + 1];
          b += img.data[i + 2];
          n++;
        }
      const d = (y * W + x) * 4;
      out.data[d] = r / n;
      out.data[d + 1] = g / n;
      out.data[d + 2] = b / n;
      out.data[d + 3] = 255;
    }
  }
  return out;
}

/** Otsu's threshold on a byte-valued array. */
export function otsu(values: Float32Array): number {
  const hist = new Float64Array(256);
  for (let i = 0; i < values.length; i++) hist[Math.max(0, Math.min(255, values[i] | 0))]++;
  const total = values.length;
  let sum = 0;
  for (let t = 0; t < 256; t++) sum += t * hist[t];
  let sumB = 0, wB = 0, best = 0, thr = 127;
  for (let t = 0; t < 256; t++) {
    wB += hist[t];
    if (!wB) continue;
    const wF = total - wB;
    if (!wF) break;
    sumB += t * hist[t];
    const mB = sumB / wB;
    const mF = (sum - sumB) / wF;
    const between = wB * wF * (mB - mF) * (mB - mF);
    if (between > best) {
      best = between;
      thr = t;
    }
  }
  return thr;
}

export interface Detection {
  quad: Quad;
  /** 0..1: how sure the detector is that it found a page and not just the whole frame. */
  confidence: number;
}

/**
 * Finds the sheet of paper: paper is usually the largest bright region. Thresholds a small blurred copy with Otsu,
 * keeps the biggest bright connected blob, then takes its extreme points along the diagonals as the four corners.
 * Falls back to a slight inset of the full frame when nothing page-like is found.
 */
export function detectDocument(img: Img): Detection {
  const small = downscale(img, 240);
  const { width: w, height: h } = small;
  const gray = boxBlur(luminance(small), w, h, 1);
  const thr = otsu(gray);
  const mask = new Uint8Array(w * h);
  for (let p = 0; p < mask.length; p++) mask[p] = gray[p] > thr ? 1 : 0;

  // Largest 4-connected bright component.
  const label = new Int32Array(w * h).fill(-1);
  const stack: number[] = [];
  let bestId = -1, bestSize = 0;
  for (let start = 0, id = 0; start < mask.length; start++) {
    if (!mask[start] || label[start] !== -1) continue;
    let size = 0;
    stack.push(start);
    label[start] = id;
    while (stack.length) {
      const p = stack.pop()!;
      size++;
      const x = p % w;
      const y = (p - x) / w;
      const nb = [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, y > 0 ? p - w : -1, y < h - 1 ? p + w : -1];
      for (const q of nb)
        if (q >= 0 && mask[q] && label[q] === -1) {
          label[q] = id;
          stack.push(q);
        }
    }
    if (size > bestSize) {
      bestSize = size;
      bestId = id;
    }
    id++;
  }

  const fallback: Detection = {
    quad: [
      { x: 0.04, y: 0.04 },
      { x: 0.96, y: 0.04 },
      { x: 0.96, y: 0.96 },
      { x: 0.04, y: 0.96 },
    ],
    confidence: 0,
  };
  const area = bestSize / (w * h);
  if (bestId < 0 || area < 0.12) return fallback;

  // Extreme points along the two diagonals give the corners even when the page is rotated or in perspective.
  let tl = { x: 0, y: 0, s: Infinity }, br = { x: 0, y: 0, s: -Infinity }, tr = { x: 0, y: 0, s: -Infinity }, bl = { x: 0, y: 0, s: Infinity };
  let touches = 0;
  for (let p = 0; p < label.length; p++) {
    if (label[p] !== bestId) continue;
    const x = p % w;
    const y = (p - x) / w;
    if (x === 0 || y === 0 || x === w - 1 || y === h - 1) touches++;
    const s = x + y;
    const d = x - y;
    if (s < tl.s) tl = { x, y, s };
    if (s > br.s) br = { x, y, s };
    if (d > tr.s) tr = { x, y, s: d };
    if (d < bl.s) bl = { x, y, s: d };
  }
  const norm = (p: { x: number; y: number }) => ({ x: (p.x + 0.5) / w, y: (p.y + 0.5) / h });
  const quad = orderQuad([norm(tl), norm(tr), norm(br), norm(bl)]);
  // A blob that fills the frame and hugs its borders is probably the whole photo, not a page on a desk.
  const border = touches / (2 * (w + h));
  const filled = quadArea(quad);
  if (filled < 0.12) return fallback;
  const confidence = Math.max(0, Math.min(1, (1 - border * 2) * Math.min(1, bestSize / (filled * w * h))));
  return { quad, confidence };
}

/** Shoelace area of a quad in normalised units (1 = whole frame). */
export function quadArea(q: Quad): number {
  let a = 0;
  for (let i = 0; i < 4; i++) {
    const p = q[i];
    const n = q[(i + 1) % 4];
    a += p.x * n.y - n.x * p.y;
  }
  return Math.abs(a) / 2;
}

/** Rotates a normalised quad by quarter turns clockwise, so crop corners follow the image when it is rotated. */
export function rotateQuad(q: Quad, turns: number): Quad {
  const t = ((turns % 4) + 4) % 4;
  let pts = q.map((p) => ({ ...p }));
  for (let i = 0; i < t; i++) pts = pts.map((p) => ({ x: 1 - p.y, y: p.x }));
  return orderQuad(pts);
}
