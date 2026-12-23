import type { DubLanguage } from '../../../supabase/functions/_shared/dub.ts'

/* The device's own voice. Browsers have speechSynthesis; the Android app's web view doesn't, so MainActivity offers AuriVoice instead. */
interface NativeVoice { speak: (text: string, lang: string, rate: number) => void; stop: () => void; has: (lang: string) => boolean }
const native = () => (window as unknown as { AuriVoice?: NativeVoice }).AuriVoice
const web = () => ('speechSynthesis' in window ? window.speechSynthesis : null)
const LOCALE: Record<DubLanguage, string> = {
  en: 'en-US', sw: 'sw-KE', fr: 'fr-FR', es: 'es-ES', pt: 'pt-BR', de: 'de-DE', it: 'it-IT', ar: 'ar-SA', hi: 'hi-IN', ko: 'ko-KR', ja: 'ja-JP', zh: 'zh-CN', ru: 'ru-RU', tr: 'tr-TR', id: 'id-ID',
}
const same = (v: SpeechSynthesisVoice, lang: DubLanguage) => v.lang.toLowerCase().split(/[-_]/)[0] === lang

export const canSpeak = () => !!native() || !!web()

/** Voices load a moment after the page does. */
export function loadVoices(): Promise<void> {
  const s = web()
  if (native() || !s || s.getVoices().length) return Promise.resolve()
  return new Promise((ok) => {
    const done = () => { clearTimeout(id); s.removeEventListener('voiceschanged', done); ok() }
    const id = setTimeout(done, 1500)
    s.addEventListener('voiceschanged', done)
  })
}
/** Whether this device has a voice for a language. */
export const hasVoice = (lang: DubLanguage) => native()?.has(LOCALE[lang]) ?? web()?.getVoices().some((v) => same(v, lang)) ?? false

export function speak(text: string, lang: DubLanguage, rate: number) {
  if (native()) return native()!.speak(text, LOCALE[lang], rate)
  const s = web()
  if (!s) return
  const u = new SpeechSynthesisUtterance(text)
  u.lang = LOCALE[lang]
  u.rate = rate
  const voices = s.getVoices().filter((v) => same(v, lang))
  u.voice = voices.find((v) => /natural|neural|premium|enhanced|google/i.test(v.name)) ?? voices[0] ?? null
  s.speak(u)
}
export function hush() {
  native()?.stop()
  web()?.cancel()
}
