// What voice-translate needs to check and tidy, without network calls, so it can be tested.
import type { Line } from './dub.ts'

export const RATE = 16_000
export const MAX_SECONDS = 30

/** Seconds of sound in a 16 kHz, mono, 16-bit WAV with a plain 44-byte header, or null when it's anything else. */
export function wavSeconds(b: Uint8Array): number | null {
  if (b.length <= 44) return null
  const text = (at: number) => String.fromCharCode(...b.subarray(at, at + 4))
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength)
  if (text(0) !== 'RIFF' || text(8) !== 'WAVE' || text(36) !== 'data') return null
  if (v.getUint16(20, true) !== 1 || v.getUint16(22, true) !== 1 || v.getUint32(24, true) !== RATE || v.getUint16(34, true) !== 16) return null
  const seconds = (b.length - 44) / (RATE * 2)
  return seconds <= MAX_SECONDS ? seconds : null
}

export interface Segment { start: number; end: number; text: string; no_speech_prob?: number; avg_logprob?: number; compression_ratio?: number }
/** Speech only. Over music or silence the recogniser makes words up, and it marks those as doubtful or repeats itself. */
export function heardLines(segments: Segment[], seconds: number): Line[] {
  const out: Line[] = []
  for (const s of segments) {
    const text = s.text.replace(/\[[^\]]*\]|\([^)]*\)|[♪♫]+/g, ' ').replace(/\s+/g, ' ').trim()
    const unsure = s.avg_logprob ?? 0
    if (!/[\p{L}\p{N}]/u.test(text) || unsure < -1.2 || ((s.no_speech_prob ?? 0) > 0.6 && unsure < -0.5) || (s.compression_ratio ?? 0) > 2.6) continue
    const start = Math.max(0, s.start)
    const end = Math.min(seconds, s.end)
    if (end > start && text !== out.at(-1)?.text) out.push({ start, end, text })
  }
  return out
}
