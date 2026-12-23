// Turns a film's subtitles into lines to be spoken. Plain TypeScript with no imports: the film-dub function and the app both use it.

export interface Line { start: number; end: number; text: string }

export const DUB_LANGUAGES = {
  en: 'English', sw: 'Swahili', fr: 'French', es: 'Spanish', pt: 'Portuguese', de: 'German', it: 'Italian',
  ar: 'Arabic', hi: 'Hindi', ko: 'Korean', ja: 'Japanese', zh: 'Chinese', ru: 'Russian', tr: 'Turkish', id: 'Indonesian',
} as const
export type DubLanguage = keyof typeof DUB_LANGUAGES
export const isDubLanguage = (x: string): x is DubLanguage => Object.hasOwn(DUB_LANGUAGES, x)

const seconds = (t: string) => t.trim().replace(',', '.').split(':').reduce((sum, x) => sum * 60 + Number(x), 0)
const TIMES = /^\s*((?:\d+:)?\d+:\d+[.,]\d+)\s*-->\s*((?:\d+:)?\d+:\d+[.,]\d+)/

/** Subtitles (SRT or WebVTT) as spoken lines. Sound notes like "[MUSIC]" are left out, and broken-up sentences are joined. */
export function spokenLines(subtitles: string): Line[] {
  const cues: Line[] = []
  for (const block of subtitles.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split(/\n\s*\n/)) {
    const rows = block.split('\n')
    const at = rows.findIndex((r) => TIMES.test(r))
    if (at < 0) continue
    const [, a, b] = TIMES.exec(rows[at])!
    const text = rows.slice(at + 1).join(' ').replace(/<[^>]*>/g, '').replace(/\[[^\]]*\]|\([^)]*\)|[♪♫]+/g, ' ').replace(/(^|\s)(?:>>|-)\s*/g, '$1').replace(/\s+/g, ' ').trim()
    const [start, end] = [seconds(a), seconds(b)]
    if (/[\p{L}\p{N}]/u.test(text) && end > start && text !== cues.at(-1)?.text) cues.push({ start, end, text })
  }
  const lines: Line[] = []
  for (const c of cues) {
    const last = lines.at(-1)
    if (last && !/[.!?…"”]$/.test(last.text) && c.start - last.end < 0.8 && last.text.length + c.text.length < 160 && c.end - last.start < 12) {
      last.text += ` ${c.text}`
      last.end = c.end
    } else lines.push({ ...c })
  }
  return lines
}

/** Lines are translated a part at a time, so the first words are ready quickly. */
export const PART = 40
export const partCount = (lines: number) => Math.ceil(lines / PART)

/** How fast to read a line so it fits before the next one. Never slower than normal, and never too fast to follow. */
export function speakingRate(text: string, room: number): number {
  const wide = (text.match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/gu) ?? []).length
  const natural = (text.length - wide) / 14 + wide / 4.5
  return Math.min(1.6, Math.max(1, natural / Math.max(room, 0.5)))
}
