// Error Level Analysis maths. Pure functions over RGBA pixel arrays, shared by the worker, the main-thread fallback
// and the Node tests.
//
// ELA re-saves the image as JPEG at a known quality and measures how much each pixel changes. Regions that were
// already compressed the same way as the rest change little; pasted, cloned or retouched regions often stand out
// because their compression history differs. It is a visual aid for a human, not proof on its own.

export const ELA_BLOCK = 16;

export interface ElaStats {
  width: number;
  height: number;
  /** Mean absolute RGB error per channel, 0–255. */
  meanError: number;
  maxError: number;
  blockCols: number;
  blockRows: number;
  /** One byte per block: 0 normal, 1 isolated outlier, 2 outlier inside a cluster of outliers. */
  hotBlocks: Uint8Array;
  /** Share of blocks in hot clusters, 0–1. */
  hotFraction: number;
  /** 0 (uniform error) … 1 (strong localized outliers). Heuristic. */
  anomaly: number;
}

function median(values: Float64Array): number {
  const sorted = Float64Array.from(values).sort();
  return sorted.length ? sorted[sorted.length >> 1] : 0;
}

/**
 * Writes |original − recompressed| per channel into `diff` (RGBA, alpha 255) and returns block statistics.
 * `diff` may be the recompressed array itself to save memory.
 */
export function computeEla(
  original: Uint8ClampedArray,
  recompressed: Uint8ClampedArray,
  width: number,
  height: number,
  diff: Uint8ClampedArray = new Uint8ClampedArray(original.length),
): ElaStats {
  const cols = Math.ceil(width / ELA_BLOCK);
  const rows = Math.ceil(height / ELA_BLOCK);
  const blockSum = new Float64Array(cols * rows);
  const blockCount = new Float64Array(cols * rows);
  let total = 0;
  let maxError = 0;

  for (let y = 0; y < height; y++) {
    const rowBase = y * width;
    const by = ((y / ELA_BLOCK) | 0) * cols;
    for (let x = 0; x < width; x++) {
      const i = (rowBase + x) * 4;
      const r = Math.abs(original[i] - recompressed[i]);
      const g = Math.abs(original[i + 1] - recompressed[i + 1]);
      const b = Math.abs(original[i + 2] - recompressed[i + 2]);
      diff[i] = r;
      diff[i + 1] = g;
      diff[i + 2] = b;
      diff[i + 3] = 255;
      const e = (r + g + b) / 3;
      total += e;
      if (e > maxError) maxError = e;
      const bi = by + ((x / ELA_BLOCK) | 0);
      blockSum[bi] += e;
      blockCount[bi]++;
    }
  }

  const means = new Float64Array(cols * rows);
  for (let i = 0; i < means.length; i++) means[i] = blockCount[i] ? blockSum[i] / blockCount[i] : 0;
  const med = median(means);
  const deviations = new Float64Array(means.length);
  for (let i = 0; i < means.length; i++) deviations[i] = Math.abs(means[i] - med);
  const mad = median(deviations) || 0.25;

  // Hot = far above the typical block (robust z-score) and visibly non-trivial in absolute terms.
  const threshold = Math.max(med + 6 * 1.4826 * mad, med * 2.2, 2);
  const hotBlocks = new Uint8Array(means.length);
  let hot = 0;
  for (let i = 0; i < means.length; i++) {
    if (means[i] > threshold) {
      hotBlocks[i] = 1;
      hot++;
    }
  }
  // Isolated hot blocks are usually sharp edges or fine texture. Splices show up as clusters, so only blocks with at
  // least two hot neighbours count (marked 2); isolated ones stay visible but marked 1.
  let clustered = 0;
  if (hot) {
    for (let i = 0; i < hotBlocks.length; i++) {
      if (!hotBlocks[i]) continue;
      const bx = i % cols;
      const by = (i / cols) | 0;
      let n = 0;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const x = bx + dx;
          const y = by + dy;
          if (x >= 0 && y >= 0 && x < cols && y < rows && hotBlocks[y * cols + x]) n++;
        }
      if (n >= 2) {
        hotBlocks[i] = 2;
        clustered++;
      }
    }
  }
  const hotFraction = means.length ? clustered / means.length : 0;

  return {
    width,
    height,
    meanError: width * height ? total / (width * height) : 0,
    maxError,
    blockCols: cols,
    blockRows: rows,
    hotBlocks,
    hotFraction,
    anomaly: anomalyScore(hotFraction),
  };
}

/** Small, localized hot regions are what splices look like; near-uniform error across the frame is not. */
export function anomalyScore(hotFraction: number): number {
  if (hotFraction < 0.004) return 0;
  if (hotFraction > 0.45) return 0.25;
  return Math.min(1, (hotFraction - 0.004) / 0.08);
}
