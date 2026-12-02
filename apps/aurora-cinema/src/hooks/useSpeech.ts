import { useCallback, useRef, useState } from 'react'

interface SR { lang: string; interimResults: boolean; continuous: boolean; start(): void; stop(): void; onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null; onend: (() => void) | null; onerror: (() => void) | null }

export function useSpeech(onText: (text: string, final: boolean) => void) {
  const Ctor = (window as unknown as { SpeechRecognition?: new () => SR; webkitSpeechRecognition?: new () => SR }).SpeechRecognition
    ?? (window as unknown as { webkitSpeechRecognition?: new () => SR }).webkitSpeechRecognition
  const [listening, setListening] = useState(false)
  const rec = useRef<SR | null>(null)
  const start = useCallback(() => {
    if (!Ctor) return
    const r = new Ctor()
    r.lang = navigator.language || 'en-US'
    r.interimResults = true
    r.continuous = false
    r.onresult = (e) => {
      const res = Array.from(e.results)
      const text = res.map((x) => x[0].transcript).join(' ')
      onText(text, res[res.length - 1].isFinal)
    }
    r.onend = () => setListening(false)
    r.onerror = () => setListening(false)
    rec.current = r
    r.start()
    setListening(true)
  }, [Ctor, onText])
  const stop = useCallback(() => { rec.current?.stop(); setListening(false) }, [])
  return { supported: !!Ctor, listening, start, stop }
}
