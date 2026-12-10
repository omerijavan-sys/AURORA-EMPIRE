// SnapDoc image pipeline. Pure functions on RGBA pixel buffers (ImageData-shaped), so they run the same in the browser,
// in a worker, and in the Node tests. No canvas APIs here.

export interface Img {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

export type FilterId = "original" | "magic" | "gray" | "color";

export const FILTERS: { id: FilterId; label: string; hint: string }[] = [
  { id: "magic", label: "Magic Document", hint: "Crisp black & white, shadows removed" },
  { id: "gray", label: "Grayscale Clean", hint: "Soft gray, even lighting" },
  { id: "color", label: "Color Enhance", hint: "Whiter paper, richer ink" },
  { id: "original", label: "Original", hint: "As captured" },
];

export function blank(width: number, height: number): Img {
  return { data: new Uint8ClampedArray(width * height * 4), width, height };
}

const clamp255 = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : v);

/** Rec. 601 luma, one byte per pixel. */
export function luminance(img: Img): Float32Array {
  const { data, width, height } = img;
  const out = new Float32Array(width * height);
  for (let i = 0, p = 0; p < out.length; i += 4, p++) out[p] = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
  return out;
}

/** Box blur with radius r (window 2r+1) using a summed-area table. O(n) regardless of r. */
export function boxBlur(src: Float32Array, width: number, height: number, r: number): Float32Array {
  const W = width + 1;
  const sat = new Float64Array(W * (height + 1));
  for (let y = 0; y < height; y++) {
    let row = 0;
    for (let x = 0; x < width; x++) {
      row += src[y * width + x];
      sat[(y + 1) * W + x + 1] = sat[y * W + x + 1] + row;
    }
  }
  const out = new Float32Array(width * height);
  for (let y = 0; y < height; y++) {
    const y0 = Math.max(0, y - r);
    const y1 = Math.min(height, y + r + 1);
    for (let x = 0; x < width; x++) {
      const x0 = Math.max(0, x - r);
      const x1 = Math.min(width, x + r + 1);
      const sum = sat[y1 * W + x1] - sat[y0 * W + x1] - sat[y1 * W + x0] + sat[y0 * W + x0];
      out[y * width + x] = sum / ((x1 - x0) * (y1 - y0));
    }
  }
  return out;
}

/** Max filter (grayscale dilation) along rows then columns: removes dark text so only the paper's lighting remains. */
function maxFilter(src: Float32Array, width: number, height: number, r: number): Float32Array {
  const tmp = new Float32Array(src.length);
  const out = new Float32Array(src.length);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let m = 0;
      for (let k = Math.max(0, x - r); k <= Math.min(width - 1, x + r); k++) m = Math.max(m, src[y * width + k]);
      tmp[y * width + x] = m;
    }
  }
  for (let x = 0; x < width; x++) {
    for (let y = 0; y < height; y++) {
      let m = 0;
      for (let k = Math.max(0, y - r); k <= Math.min(height - 1, y + r); k++) m = Math.max(m, tmp[k * width + x]);
      out[y * width + x] = m;
    }
  }
  return out;
}

/**
 * Estimates the paper's brightness under uneven light (shadows, a phone's vignette) at every pixel. Works on a small
 * copy for speed: max filter wipes out text strokes, then a blur smooths the result, then it is scaled back up.
 */
export function paperBackground(gray: Float32Array, width: number, height: number): Float32Array {
  const scale = Math.max(1, Math.ceil(Math.max(width, height) / 320));
  const sw = Math.max(1, Math.ceil(width / scale));
  const sh = Math.max(1, Math.ceil(height / scale));
  const small = new Float32Array(sw * sh);
  for (let y = 0; y < sh; y++) {
    for (let x = 0; x < sw; x++) {
      let sum = 0;
      let n = 0;
      for (let yy = y * scale; yy < Math.min(height, (y + 1) * scale); yy++)
        for (let xx = x * scale; xx < Math.min(width, (x + 1) * scale); xx++) {
          sum += gray[yy * width + xx];
          n++;
        }
      small[y * sw + x] = n ? sum / n : 0;
    }
  }
  const r = Math.max(2, Math.round(Math.min(sw, sh) / 40));
  const bgSmall = boxBlur(maxFilter(small, sw, sh, r), sw, sh, r * 2);
  // Bilinear upscale back to full size.
  const out = new Float32Array(width * height);
  for (let y = 0; y < height; y++) {
    const fy = Math.min(sh - 1, Math.max(0, (y + 0.5) / scale - 0.5));
    const y0 = Math.floor(fy);
    const y1 = Math.min(sh - 1, y0 + 1);
    const ty = fy - y0;
    for (let x = 0; x < width; x++) {
      const fx = Math.min(sw - 1, Math.max(0, (x + 0.5) / scale - 0.5));
      const x0 = Math.floor(fx);
      const x1 = Math.min(sw - 1, x0 + 1);
      const tx = fx - x0;
      const a = bgSmall[y0 * sw + x0] * (1 - tx) + bgSmall[y0 * sw + x1] * tx;
      const b = bgSmall[y1 * sw + x0] * (1 - tx) + bgSmall[y1 * sw + x1] * tx;
      out[y * width + x] = Math.max(1, a * (1 - ty) + b * ty);
    }
  }
  return out;
}

/** Value at the given fraction (0..1) of a sorted histogram of byte values. */
function percentile(values: Float32Array, q: number): number {
  const hist = new Uint32Array(256);
  for (let i = 0; i < values.length; i++) hist[Math.max(0, Math.min(255, values[i] | 0))]++;
  const target = q * values.length;
  let acc = 0;
  for (let v = 0; v < 256; v++) {
    acc += hist[v];
    if (acc >= target) return v;
  }
  return 255;
}

function fromGray(gray: Float32Array, width: number, height: number): Img {
  const out = blank(width, height);
  for (let p = 0, i = 0; p < gray.length; p++, i += 4) {
    const v = clamp255(gray[p]);
    out.data[i] = out.data[i + 1] = out.data[i + 2] = v;
    out.data[i + 3] = 255;
  }
  return out;
}

/** Grayscale Clean: lighting flattened to white paper, then levels stretched so ink is a deep, even gray. */
export function grayscaleClean(img: Img): Img {
  const { width, height } = img;
  const gray = luminance(img);
  const bg = paperBackground(gray, width, height);
  const norm = new Float32Array(gray.length);
  for (let p = 0; p < gray.length; p++) norm[p] = Math.min(255, (gray[p] / bg[p]) * 245);
  const lo = percentile(norm, 0.01);
  const hi = Math.max(lo + 32, Math.min(250, percentile(norm, 0.9)));
  for (let p = 0; p < norm.length; p++) {
    const t = Math.max(0, Math.min(1, (norm[p] - lo) / (hi - lo)));
    norm[p] = 255 * Math.pow(t, 1.25); // slight gamma deepens mid-gray ink
  }
  return fromGray(norm, width, height);
}

/**
 * Magic Document: adaptive black & white. Each pixel is compared with the paper brightness around it, so text stays
 * black and paper turns white even across shadows and folds. A narrow ramp keeps stroke edges smooth instead of jagged.
 */
export function magicDocument(img: Img, strength = 0.5): Img {
  const { width, height } = img;
  const gray = luminance(img);
  const bg = paperBackground(gray, width, height);
  // Local contrast: compare with a mid-size neighbourhood too, so faint print on gray paper still separates.
  const local = boxBlur(gray, width, height, Math.max(6, Math.round(Math.min(width, height) / 60)));
  const cut = 0.86 - strength * 0.08; // ratio below which a pixel is ink
  const out = new Float32Array(gray.length);
  for (let p = 0; p < gray.length; p++) {
    const ratio = Math.min(gray[p] / bg[p], (gray[p] + 12) / Math.max(1, local[p]));
    const t = (ratio - (cut - 0.06)) / 0.12; // 0 → ink, 1 → paper
    out[p] = t <= 0 ? 0 : t >= 1 ? 255 : 255 * t * t * (3 - 2 * t);
  }
  return fromGray(out, width, height);
}

/** Color Enhance: white-balances to the paper, stretches contrast and boosts saturation for stamps, logos and highlights. */
export function colorEnhance(img: Img): Img {
  const { data, width, height } = img;
  const gray = luminance(img);
  const bg = paperBackground(gray, width, height);
  // Paper color: average of the brightest pixels, used to neutralise a warm or blue cast.
  const bright = percentile(gray, 0.9);
  let r = 0, g = 0, b = 0, n = 0;
  for (let p = 0, i = 0; p < gray.length; p++, i += 4)
    if (gray[p] >= bright) {
      r += data[i];
      g += data[i + 1];
      b += data[i + 2];
      n++;
    }
  const avg = n ? (r + g + b) / (3 * n) : 255;
  const wr = n ? avg / Math.max(1, r / n) : 1;
  const wg = n ? avg / Math.max(1, g / n) : 1;
  const wb = n ? avg / Math.max(1, b / n) : 1;
  const out = blank(width, height);
  const o = out.data;
  for (let p = 0, i = 0; p < gray.length; p++, i += 4) {
    const gain = 245 / bg[p];
    let R = data[i] * wr * gain;
    let G = data[i + 1] * wg * gain;
    let B = data[i + 2] * wb * gain;
    const L = 0.299 * R + 0.587 * G + 0.114 * B;
    // Saturation boost around the pixel's own luma, then an S-curve for contrast.
    const sat = 1.35;
    R = L + (R - L) * sat;
    G = L + (G - L) * sat;
    B = L + (B - L) * sat;
    o[i] = clamp255(sCurve(R));
    o[i + 1] = clamp255(sCurve(G));
    o[i + 2] = clamp255(sCurve(B));
    o[i + 3] = 255;
  }
  return out;
}

function sCurve(v: number): number {
  const t = Math.max(0, Math.min(1, v / 255));
  const k = t < 0.5 ? 2 * t * t : 1 - 2 * (1 - t) * (1 - t);
  return 255 * (0.35 * t + 0.65 * k);
}

export function applyFilter(img: Img, id: FilterId): Img {
  switch (id) {
    case "magic":
      return magicDocument(img);
    case "gray":
      return grayscaleClean(img);
    case "color":
      return colorEnhance(img);
    default:
      return img;
  }
}

/** Rotates by quarter turns clockwise (1 = 90°, 2 = 180°, 3 = 270°). */
export function rotateQuarter(img: Img, turns: number): Img {
  const q = ((turns % 4) + 4) % 4;
  if (q === 0) return img;
  const { data, width, height } = img;
  const out = q === 2 ? blank(width, height) : blank(height, width);
  const W = out.width;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let nx: number, ny: number;
      if (q === 1) [nx, ny] = [height - 1 - y, x];
      else if (q === 2) [nx, ny] = [width - 1 - x, height - 1 - y];
      else [nx, ny] = [y, width - 1 - x];
      const s = (y * width + x) * 4;
      const d = (ny * W + nx) * 4;
      out.data[d] = data[s];
      out.data[d + 1] = data[s + 1];
      out.data[d + 2] = data[s + 2];
      out.data[d + 3] = data[s + 3];
    }
  }
  return out;
}
