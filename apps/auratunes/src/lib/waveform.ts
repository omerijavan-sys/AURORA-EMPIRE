/** Deterministic pseudo-random peaks so a track always has the same waveform. */
export function generatePeaks(seed: number, count: number): number[] {
  let s = seed * 9301 + 49297;
  const rand = () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };
  const peaks: number[] = [];
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    // song-like envelope: soft intro, bigger middle, fade out
    const env = 0.35 + 0.65 * Math.sin(Math.PI * Math.min(1, t * 1.05)) ** 0.7;
    const wobble = 0.55 + 0.45 * Math.sin(i * 0.55 + seed);
    peaks.push(Math.max(0.12, Math.min(1, env * (0.45 + rand() * 0.55) * (0.7 + wobble * 0.3))));
  }
  return peaks;
}

const CRIMSON = [239, 68, 68];
const GOLD = [245, 158, 11];

/** crimson → gold, t in 0..1 */
export function auraColor(t: number): string {
  const c = CRIMSON.map((v, i) => Math.round(v + (GOLD[i] - v) * t));
  return `rgb(${c[0]} ${c[1]} ${c[2]})`;
}
