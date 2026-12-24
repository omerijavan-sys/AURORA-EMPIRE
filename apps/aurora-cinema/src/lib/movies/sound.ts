/* Sums for the live translator's sound: where to cut it, whether anything is in it, and how to pack it. */
export const RATE = 16_000

/** Where to cut a stretch of sound: the quietest moment in its last part, so words stay whole. */
export function quietest(sound: Float32Array): number {
  const step = RATE * 0.1
  const wide = RATE * 0.3
  let best = sound.length
  let low = Infinity
  for (let at = Math.floor(Math.max(sound.length * 0.55, sound.length - RATE * 4)); at + wide <= sound.length; at += step) {
    let sum = 0
    for (let i = at; i < at + wide; i++) sum += sound[i] * sound[i]
    if (sum <= low) { low = sum; best = at + wide / 2 }
  }
  return Math.floor(best)
}

/** Nobody can be heard in it. */
export function silent(sound: Float32Array): boolean {
  let sum = 0
  for (const x of sound) sum += x * x
  return Math.sqrt(sum / Math.max(1, sound.length)) < 0.002
}

/** 16 kHz, mono, 16-bit WAV. */
export function wav(sound: Float32Array): ArrayBuffer {
  const out = new DataView(new ArrayBuffer(44 + sound.length * 2))
  const text = (at: number, s: string) => { for (let i = 0; i < s.length; i++) out.setUint8(at + i, s.charCodeAt(i)) }
  text(0, 'RIFF'); out.setUint32(4, 36 + sound.length * 2, true); text(8, 'WAVEfmt ')
  out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, 1, true)
  out.setUint32(24, RATE, true); out.setUint32(28, RATE * 2, true); out.setUint16(32, 2, true); out.setUint16(34, 16, true)
  text(36, 'data'); out.setUint32(40, sound.length * 2, true)
  for (let i = 0; i < sound.length; i++) out.setInt16(44 + i * 2, Math.max(-1, Math.min(1, sound[i])) * 32767, true)
  return out.buffer
}

export interface Span { from: number; to: number }
/** How far on from `now` everything has been heard, without a gap. */
export function heardTo(spans: Iterable<Span>, now: number): number {
  let edge = now
  for (const s of [...spans].sort((a, b) => a.from - b.from)) if (s.from <= edge + 0.3 && s.to > edge) edge = s.to
  return edge
}
