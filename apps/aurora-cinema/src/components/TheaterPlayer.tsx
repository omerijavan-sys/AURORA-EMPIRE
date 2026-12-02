import { AnimatePresence, motion } from 'framer-motion'
import {
  ArrowLeft, Captions, Check, Copy, Gauge, Lightbulb, Loader2, Maximize, MessageCircle, Minimize, Pause, Play, RotateCcw, RotateCw, Send, Settings2, Users, Volume2, VolumeX,
} from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { loadYouTube, type YTPlayer } from '../hooks/useYouTube'
import { useLibrary } from '../lib/library'
import { partyLink, selfId, type PartyMessage, type PartyRoom } from '../lib/party'
import { getTrailerKey } from '../lib/tmdb'
import type { Title } from '../lib/types'

interface Props {
  title: Title
  videoKey?: string
  label?: string
  party?: PartyRoom | null
  onClose: () => void
}

const fmt = (s: number) => {
  if (!isFinite(s) || s < 0) s = 0
  const m = Math.floor(s / 60)
  const sec = Math.floor(s % 60)
  return `${m}:${sec.toString().padStart(2, '0')}`
}
const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2]
const QUALITY_LABEL: Record<string, string> = { highres: '4K+', hd2160: '2160p 4K', hd1440: '1440p', hd1080: '1080p HD', hd720: '720p HD', large: '480p', medium: '360p', small: '240p', tiny: '144p', auto: 'Auto' }
const EMOJIS = ['🔥', '😂', '😱', '😍', '👏', '🍿']

interface ChatLine { id: string; name: string; text: string; mine: boolean; at: number }
interface Floater { id: string; emoji: string; x: number; drift: number }

export function TheaterPlayer({ title, videoKey, label, party, onClose }: Props) {
  const host = useRef<HTMLDivElement>(null)
  const shell = useRef<HTMLDivElement>(null)
  const player = useRef<YTPlayer | null>(null)
  const suppress = useRef(false)
  const [key, setKey] = useState<string | null>(videoKey ?? null)
  const [ready, setReady] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [playing, setPlaying] = useState(false)
  const [time, setTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [muted, setMuted] = useState(false)
  const [rate, setRate] = useState(1)
  const [quality, setQuality] = useState('auto')
  const [qualities, setQualities] = useState<string[]>([])
  const [cc, setCc] = useState(false)
  const [dim, setDim] = useState(35)
  const [hud, setHud] = useState(true)
  const [menu, setMenu] = useState<null | 'speed' | 'quality' | 'lights'>(null)
  const [fs, setFs] = useState(false)
  const [chatOpen, setChatOpen] = useState(!!party)
  const [chat, setChat] = useState<ChatLine[]>([])
  const [draft, setDraft] = useState('')
  const [floaters, setFloaters] = useState<Floater[]>([])
  const [peers, setPeers] = useState<{ id: string; name: string }[]>([])
  const [copied, setCopied] = useState(false)
  const [inviteText, setInviteText] = useState<string | null>(null)
  const hideTimer = useRef<number | undefined>(undefined)
  const { saveProgress, progressOf } = useLibrary()
  const resumeAt = useRef(0)

  useEffect(() => {
    if (key) return
    getTrailerKey(title).then((k) => (k ? setKey(k) : setError('No trailer is available for this title yet.')))
  }, [key, title])

  // Resume from saved progress
  useEffect(() => {
    const p = progressOf(title)
    if (p && p.duration && p.position / p.duration < 0.95 && !videoKey) resumeAt.current = p.position
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  /* ---------- party wiring ---------- */
  const broadcastState = useCallback(() => {
    const p = player.current
    if (!party || !p || !key) return
    party.send({ kind: 'state', from: selfId, playing: p.getPlayerState() === 1, time: p.getCurrentTime(), at: Date.now(), video: key })
  }, [party, key])

  const spawn = useCallback((emoji: string) => {
    const id = crypto.randomUUID()
    setFloaters((f) => [...f, { id, emoji, x: 10 + Math.random() * 80, drift: (Math.random() - 0.5) * 120 }])
    setTimeout(() => setFloaters((f) => f.filter((x) => x.id !== id)), 3300)
  }, [])

  useEffect(() => {
    if (!party) return
    party.onPeers = setPeers
    const off = party.on((m: PartyMessage) => {
      const p = player.current
      if (m.kind === 'chat') setChat((c) => [...c.slice(-80), { id: crypto.randomUUID(), name: m.name, text: m.text, mine: false, at: m.at }])
      if (m.kind === 'react') spawn(m.emoji)
      if (m.kind === 'hello') { setChat((c) => [...c, { id: crypto.randomUUID(), name: '', text: `${m.name} joined the party`, mine: false, at: m.at }]); broadcastState() }
      if (m.kind === 'state' && p) {
        if (m.video !== key) { setKey(m.video); return }
        suppress.current = true
        const target = m.time + (m.playing ? (Date.now() - m.at) / 1000 : 0)
        if (Math.abs(p.getCurrentTime() - target) > 1.2) p.seekTo(target, true)
        if (m.playing) p.playVideo(); else p.pauseVideo()
        setTimeout(() => (suppress.current = false), 600)
      }
    })
    return () => { off() }
  }, [party, key, spawn, broadcastState])

  /* ---------- player ---------- */
  useEffect(() => {
    if (!key || !host.current) return
    let destroyed = false
    const mount = document.createElement('div')
    host.current.innerHTML = ''
    host.current.appendChild(mount)
    loadYouTube()
      .then((YT) => {
        if (destroyed) return
        player.current = new YT.Player(mount, {
          videoId: key,
          width: '100%',
          height: '100%',
          playerVars: { autoplay: 1, controls: 0, rel: 0, modestbranding: 1, playsinline: 1, iv_load_policy: 3, disablekb: 1, fs: 0, cc_load_policy: 0, start: Math.floor(resumeAt.current) },
          events: {
            onReady: (e: { target: YTPlayer }) => {
              setReady(true)
              setDuration(e.target.getDuration())
              e.target.playVideo()
              setQualities(e.target.getAvailableQualityLevels?.() ?? [])
              if (party) party.send({ kind: 'hello', from: selfId, name: party.name, at: Date.now() })
            },
            onStateChange: (e: { data: number; target: YTPlayer }) => {
              setPlaying(e.data === 1)
              if (e.data === 1) {
                setDuration(e.target.getDuration())
                const q = e.target.getAvailableQualityLevels?.() ?? []
                if (q.length) setQualities(q)
              }
              if ((e.data === 1 || e.data === 2) && !suppress.current) broadcastState()
            },
            onError: () => setError('This video can’t be played here. Try another clip from the Trailers tab.'),
          },
        })
      })
      .catch(() => setError('The video service could not be reached. Check your connection and try again.'))
    return () => {
      destroyed = true
      try { player.current?.destroy() } catch { /* already gone */ }
      player.current = null
      setReady(false)
    }
    // broadcastState and party are stable per mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  // Tick + save progress
  useEffect(() => {
    const id = setInterval(() => {
      const p = player.current
      if (!p || !ready) return
      const t = p.getCurrentTime?.() ?? 0
      const d = p.getDuration?.() ?? 0
      setTime(t)
      if (d) setDuration(d)
    }, 250)
    const save = setInterval(() => {
      const p = player.current
      if (p && ready && p.getDuration()) saveProgress(title, p.getCurrentTime(), p.getDuration(), label ?? 'Trailer')
    }, 5000)
    return () => { clearInterval(id); clearInterval(save) }
  }, [ready, saveProgress, title, label])

  const close = useCallback(() => {
    const p = player.current
    if (p && ready && p.getDuration()) saveProgress(title, p.getCurrentTime(), p.getDuration(), label ?? 'Trailer')
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {})
    onClose()
  }, [ready, saveProgress, title, label, onClose])

  /* ---------- HUD visibility ---------- */
  const poke = useCallback(() => {
    setHud(true)
    clearTimeout(hideTimer.current)
    hideTimer.current = window.setTimeout(() => setHud(false), 2600)
  }, [])
  useEffect(() => { poke(); return () => clearTimeout(hideTimer.current) }, [poke])
  const hudVisible = hud || !playing || menu !== null || !!error

  /* ---------- controls ---------- */
  const toggle = useCallback(() => {
    const p = player.current
    if (!p) return
    if (p.getPlayerState() === 1) p.pauseVideo(); else p.playVideo()
  }, [])
  const skip = useCallback((s: number) => {
    const p = player.current
    if (!p) return
    p.seekTo(Math.max(0, Math.min(p.getDuration() - 0.5, p.getCurrentTime() + s)), true)
    setTimeout(broadcastState, 300)
  }, [broadcastState])
  const toggleMute = useCallback(() => {
    const p = player.current
    if (!p) return
    if (p.isMuted()) { p.unMute(); setMuted(false) } else { p.mute(); setMuted(true) }
  }, [])
  const toggleCc = useCallback(() => {
    const p = player.current
    if (!p) return
    try {
      if (cc) p.unloadModule('captions')
      else { p.loadModule('captions'); p.setOption('captions', 'track', { languageCode: navigator.language.split('-')[0] || 'en' }) }
    } catch { /* captions module unavailable */ }
    setCc((v) => !v)
  }, [cc])
  const toggleFs = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen()
    else void shell.current?.requestFullscreen?.().catch(() => {})
  }, [])
  useEffect(() => {
    const f = () => setFs(!!document.fullscreenElement)
    document.addEventListener('fullscreenchange', f)
    return () => document.removeEventListener('fullscreenchange', f)
  }, [])

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return
      poke()
      if (e.key === ' ' || e.key === 'k') { e.preventDefault(); toggle() }
      else if (e.key === 'ArrowRight' || e.key === 'l') skip(10)
      else if (e.key === 'ArrowLeft' || e.key === 'j') skip(-10)
      else if (e.key === 'f') toggleFs()
      else if (e.key === 'm') toggleMute()
      else if (e.key === 'c') toggleCc()
      else if (e.key === 'Escape' && !document.fullscreenElement) close()
    }
    addEventListener('keydown', k)
    return () => removeEventListener('keydown', k)
  }, [poke, toggle, skip, toggleFs, toggleMute, toggleCc, close])

  useEffect(() => {
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = prev }
  }, [])

  const sendChat = () => {
    const text = draft.trim()
    if (!text || !party) return
    const at = Date.now()
    party.send({ kind: 'chat', from: selfId, name: party.name, text, at })
    setChat((c) => [...c.slice(-80), { id: crypto.randomUUID(), name: party.name, text, mine: true, at }])
    setDraft('')
  }
  const react = (emoji: string) => {
    spawn(emoji)
    party?.send({ kind: 'react', from: selfId, emoji, at: Date.now() })
  }
  const copyInvite = async () => {
    if (!party) return
    const link = partyLink(party.code, title.type, title.id)
    const done = () => { setCopied(true); setTimeout(() => setCopied(false), 2000) }
    try {
      if (navigator.share && matchMedia('(pointer: coarse)').matches) { await navigator.share({ title: `Watch ${title.title} with me`, url: link }); return }
    } catch (e) {
      if ((e as Error).name === 'AbortError') return
    }
    try {
      await navigator.clipboard.writeText(link)
      done()
    } catch {
      // Android WebView may refuse the async clipboard; fall back to a selected text area.
      const ta = document.createElement('textarea')
      ta.value = link
      ta.setAttribute('readonly', '')
      ta.style.cssText = 'position:fixed;opacity:0'
      document.body.appendChild(ta)
      ta.select()
      const ok = document.execCommand('copy')
      ta.remove()
      if (ok) done(); else { setInviteText(link); setChatOpen(true) }
    }
  }

  const pct = duration ? (time / duration) * 100 : 0
  const showChat = !!party && chatOpen && (hudVisible || !playing)
  const recent = chat.filter((c) => Date.now() - c.at < 5000).slice(-3)

  return (
    <motion.div
      ref={shell}
      className="fixed inset-0 z-[60] bg-black"
      style={{ cursor: hudVisible ? 'default' : 'none' }}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onMouseMove={poke}
      onTouchStart={poke}
      role="dialog"
      aria-label={`${title.title} player`}
    >
      {/* Ambient theater glow — the "lights" */}
      <div className="pointer-events-none absolute inset-0 transition-opacity duration-700" style={{ opacity: 1 - dim / 100, background: `radial-gradient(60% 50% at 50% 50%, color-mix(in oklab, ${title.accent} 55%, transparent) 0%, transparent 70%)` }} />

      <div className={`absolute inset-0 flex items-center justify-center transition-[padding] duration-500 ${showChat ? 'lg:pr-[22rem]' : ''}`}>
        <div className="relative aspect-video max-h-full w-full overflow-hidden" style={{ boxShadow: dim < 80 ? `0 0 140px -20px color-mix(in oklab, ${title.accent} 60%, transparent)` : 'none' }}>
          <div ref={host} className="absolute inset-0 [&>iframe]:h-full [&>iframe]:w-full" />
          {/* click layer (keeps YouTube UI from stealing focus) */}
          <button type="button" aria-label={playing ? 'Pause' : 'Play'} className="absolute inset-0 h-full w-full cursor-[inherit]" onClick={() => { toggle(); poke() }} onDoubleClick={toggleFs} />
          {!ready && !error && <div className="absolute inset-0 grid place-items-center"><Loader2 className="h-8 w-8 animate-spin text-white/70" /></div>}
        </div>
      </div>

      {/* Floating reactions */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        {floaters.map((f) => (
          <span key={f.id} className="reaction-float absolute bottom-24 text-4xl drop-shadow-[0_4px_12px_rgba(0,0,0,0.5)]" style={{ left: `${f.x}%`, ['--drift' as string]: `${f.drift}px` }}>{f.emoji}</span>
        ))}
      </div>

      {/* Peeking chat bubbles while HUD is hidden */}
      {party && !showChat && recent.length > 0 && (
        <div className="pointer-events-none absolute bottom-28 right-5 flex w-72 flex-col items-end gap-2">
          {recent.map((c) => <div key={c.id} className="glass rounded-[18px] px-3 py-2 text-sm"><b className="mr-1">{c.name}</b>{c.text}</div>)}
        </div>
      )}

      {error && (
        <div className="absolute inset-0 grid place-items-center p-6">
          <div className="glass glass-strong max-w-sm rounded-[28px] p-6 text-center">
            <p className="text-sm text-white/85">{error}</p>
            <button type="button" onClick={close} className="mt-4 rounded-full bg-white px-5 py-2 text-sm font-semibold text-black">Close</button>
          </div>
        </div>
      )}

      <AnimatePresence>
        {hudVisible && !error && (
          <>
            {/* Top HUD */}
            <motion.div initial={{ opacity: 0, y: -16, filter: 'blur(6px)' }} animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }} exit={{ opacity: 0, y: -16, filter: 'blur(6px)' }} transition={{ duration: 0.35 }}
              className="absolute inset-x-3 top-3 flex items-center gap-3 sm:inset-x-6 sm:top-5">
              <button type="button" onClick={close} aria-label="Close player" className="glass grid h-11 w-11 shrink-0 place-items-center rounded-full"><ArrowLeft className="h-5 w-5" /></button>
              <div className="glass min-w-0 rounded-full px-4 py-2">
                <div className="truncate text-sm font-semibold">{title.title}</div>
                <div className="truncate text-[11px] text-white/60">{label ?? 'Official Trailer'}</div>
              </div>
              <div className="flex-1" />
              {party && (
                <>
                  <span className="glass hidden items-center gap-2 rounded-full px-3 py-2 text-xs sm:flex"><span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" />Room {party.code} · {peers.length + 1} watching</span>
                  <button type="button" onClick={copyInvite} className="glass flex items-center gap-2 rounded-full px-3.5 py-2.5 text-xs font-semibold">{copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}{copied ? 'Link copied' : 'Invite'}</button>
                  <button type="button" onClick={() => setChatOpen((v) => !v)} aria-pressed={chatOpen} aria-label="Toggle chat" className="glass grid h-11 w-11 place-items-center rounded-full"><MessageCircle className="h-5 w-5" /></button>
                </>
              )}
            </motion.div>

            {/* Center transport */}
            <motion.div initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.9 }} transition={{ type: 'spring', stiffness: 260, damping: 22 }}
              className={`pointer-events-none absolute inset-0 flex items-center justify-center gap-6 sm:gap-10 ${showChat ? 'lg:pr-[22rem]' : ''}`}>
              <button type="button" onClick={() => skip(-10)} aria-label="Back 10 seconds" className="glass pointer-events-auto grid h-14 w-14 place-items-center rounded-full"><RotateCcw className="h-5 w-5" /><span className="sr-only">10</span></button>
              <button type="button" onClick={toggle} aria-label={playing ? 'Pause' : 'Play'} className="glass pointer-events-auto grid h-20 w-20 place-items-center rounded-full">{playing ? <Pause className="h-8 w-8 fill-white" /> : <Play className="ml-1 h-8 w-8 fill-white" />}</button>
              <button type="button" onClick={() => skip(10)} aria-label="Forward 10 seconds" className="glass pointer-events-auto grid h-14 w-14 place-items-center rounded-full"><RotateCw className="h-5 w-5" /></button>
            </motion.div>

            {/* Bottom HUD */}
            <motion.div initial={{ opacity: 0, y: 24, filter: 'blur(6px)' }} animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }} exit={{ opacity: 0, y: 24, filter: 'blur(6px)' }} transition={{ duration: 0.35 }}
              className={`absolute inset-x-3 bottom-3 sm:inset-x-6 sm:bottom-6 ${showChat ? 'lg:right-[23.5rem]' : ''}`}>
              <div className="glass rounded-[28px] px-4 pb-3 pt-3 sm:px-6">
                <div className="flex items-center gap-3 text-xs tabular-nums text-white/80">
                  <span>{fmt(time)}</span>
                  <div className="group relative h-6 flex-1">
                    <div className="absolute inset-x-0 top-1/2 h-1.5 -translate-y-1/2 overflow-hidden rounded-full bg-white/20 transition-all group-hover:h-2">
                      <div className="h-full rounded-full bg-gradient-to-r from-crimson to-gold" style={{ width: `${pct}%` }} />
                    </div>
                    <input aria-label="Seek" type="range" min={0} max={duration || 0} step={0.1} value={time}
                      onChange={(e) => { const v = Number(e.target.value); setTime(v); player.current?.seekTo(v, true) }}
                      onMouseUp={broadcastState} onTouchEnd={broadcastState}
                      className="absolute inset-0 h-full w-full cursor-pointer opacity-0" />
                  </div>
                  <span>-{fmt(duration - time)}</span>
                </div>
                <div className="mt-2 flex items-center gap-1 sm:gap-2">
                  <HudBtn label={playing ? 'Pause' : 'Play'} onClick={toggle}>{playing ? <Pause className="h-5 w-5 fill-white" /> : <Play className="h-5 w-5 fill-white" />}</HudBtn>
                  <HudBtn label="Back 10 seconds" onClick={() => skip(-10)}><RotateCcw className="h-5 w-5" /></HudBtn>
                  <HudBtn label="Forward 10 seconds" onClick={() => skip(10)}><RotateCw className="h-5 w-5" /></HudBtn>
                  <HudBtn label={muted ? 'Unmute' : 'Mute'} onClick={toggleMute}>{muted ? <VolumeX className="h-5 w-5" /> : <Volume2 className="h-5 w-5" />}</HudBtn>
                  {party && (
                    <div className="ml-1 hidden items-center gap-0.5 sm:flex">
                      {EMOJIS.map((e) => <button key={e} type="button" onClick={() => react(e)} aria-label={`React ${e}`} className="grid h-9 w-9 place-items-center rounded-full text-lg transition hover:scale-125 hover:bg-white/10">{e}</button>)}
                    </div>
                  )}
                  <div className="flex-1" />
                  <div className="relative">
                    <HudBtn label="Playback speed" active={menu === 'speed'} onClick={() => setMenu(menu === 'speed' ? null : 'speed')}><Gauge className="h-5 w-5" /><span className="hidden text-xs sm:inline">{rate}×</span></HudBtn>
                    {menu === 'speed' && (
                      <Menu>{SPEEDS.map((s) => <MenuItem key={s} active={rate === s} onClick={() => { player.current?.setPlaybackRate(s); setRate(s); setMenu(null) }}>{s === 1 ? 'Normal' : `${s}×`}</MenuItem>)}</Menu>
                    )}
                  </div>
                  <div className="relative">
                    <HudBtn label="Quality" active={menu === 'quality'} onClick={() => setMenu(menu === 'quality' ? null : 'quality')}><Settings2 className="h-5 w-5" /><span className="hidden text-xs sm:inline">{QUALITY_LABEL[quality] ?? quality}</span></HudBtn>
                    {menu === 'quality' && (
                      <Menu>
                        {['auto', ...qualities.filter((q) => q !== 'auto')].map((q) => (
                          <MenuItem key={q} active={quality === q} onClick={() => { try { player.current?.setPlaybackQuality(q === 'auto' ? 'default' : q) } catch { /* unsupported */ } setQuality(q); setMenu(null) }}>{QUALITY_LABEL[q] ?? q}</MenuItem>
                        ))}
                        <p className="px-3 pb-1 pt-2 text-[10px] leading-snug text-white/45">Quality is a preference; the stream adapts to your connection.</p>
                      </Menu>
                    )}
                  </div>
                  <HudBtn label={cc ? 'Subtitles off' : 'Subtitles on'} active={cc} onClick={toggleCc}><Captions className="h-5 w-5" /></HudBtn>
                  <div className="relative">
                    <HudBtn label="Theater lights" active={menu === 'lights'} onClick={() => setMenu(menu === 'lights' ? null : 'lights')}><Lightbulb className="h-5 w-5" /></HudBtn>
                    {menu === 'lights' && (
                      <Menu>
                        <div className="w-56 px-3 py-2">
                          <div className="mb-2 flex justify-between text-xs"><span>Theater Lights</span><span className="text-white/60">{dim === 100 ? 'Off' : `${100 - dim}%`}</span></div>
                          <input type="range" min={0} max={100} value={dim} onChange={(e) => setDim(Number(e.target.value))} aria-label="Theater lights dimmer" className="w-full accent-[#f5c451]" />
                          <div className="mt-1 flex justify-between text-[10px] text-white/45"><span>Lights up</span><span>Lights out</span></div>
                        </div>
                      </Menu>
                    )}
                  </div>
                  {party && <HudBtn label="Chat" active={chatOpen} onClick={() => setChatOpen((v) => !v)}><Users className="h-5 w-5" /></HudBtn>}
                  <HudBtn label={fs ? 'Exit fullscreen' : 'Fullscreen'} onClick={toggleFs}>{fs ? <Minimize className="h-5 w-5" /> : <Maximize className="h-5 w-5" />}</HudBtn>
                </div>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* Party side-chat */}
      <AnimatePresence>
        {showChat && party && (
          <motion.aside initial={{ x: 40, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: 40, opacity: 0 }} transition={{ type: 'spring', stiffness: 260, damping: 28 }}
            className="glass glass-strong absolute inset-x-3 bottom-28 top-20 flex flex-col rounded-[28px] sm:inset-x-auto sm:right-6 sm:top-20 sm:w-80 lg:bottom-6">
            <div className="border-b border-white/10 px-4 py-3">
              <div className="text-sm font-semibold">Watch Party</div>
              <div className="text-[11px] text-white/55">
                {party.mode === 'realtime' ? 'Live sync across devices' : 'Same-device sync — open the invite in another tab. Connect Supabase to invite friends anywhere.'}
              </div>
              {inviteText && <input readOnly value={inviteText} onFocus={(e) => e.currentTarget.select()} aria-label="Invite link" className="mt-2 w-full rounded-full bg-white/10 px-3 py-1.5 text-[11px] outline-none" />}
              <div className="mt-2 flex flex-wrap gap-1.5">
                <span className="rounded-full bg-white/10 px-2 py-0.5 text-[11px]">{party.name} (you)</span>
                {peers.map((p) => <span key={p.id} className="rounded-full bg-white/10 px-2 py-0.5 text-[11px]">{p.name}</span>)}
              </div>
            </div>
            <div className="no-scrollbar flex-1 space-y-2 overflow-y-auto p-3">
              {chat.length === 0 && <p className="px-1 text-xs text-white/50">Say hi — messages and reactions are shared with everyone in room {party.code}.</p>}
              {chat.map((c) => c.name ? (
                <div key={c.id} className={`flex ${c.mine ? 'justify-end' : 'justify-start'}`}>
                  <div className={`max-w-[85%] rounded-[16px] px-3 py-1.5 text-sm ${c.mine ? 'bg-gradient-to-br from-crimson/80 to-[#c7712c]/80' : 'bg-white/10'}`}>
                    {!c.mine && <div className="text-[10px] font-semibold text-white/60">{c.name}</div>}
                    {c.text}
                  </div>
                </div>
              ) : <p key={c.id} className="text-center text-[11px] text-white/45">{c.text}</p>)}
            </div>
            <div className="flex gap-1 px-3 sm:hidden">
              {EMOJIS.map((e) => <button key={e} type="button" onClick={() => react(e)} className="grid h-9 flex-1 place-items-center rounded-full text-lg hover:bg-white/10">{e}</button>)}
            </div>
            <form className="flex gap-2 p-3" onSubmit={(e) => { e.preventDefault(); sendChat() }}>
              <input value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={300} placeholder="Message the room…" aria-label="Chat message" className="min-w-0 flex-1 rounded-full bg-white/10 px-4 py-2 text-sm outline-none placeholder:text-white/40 focus:bg-white/15" />
              <button type="submit" aria-label="Send" className="grid h-9 w-9 place-items-center rounded-full bg-white text-black"><Send className="h-4 w-4" /></button>
            </form>
          </motion.aside>
        )}
      </AnimatePresence>
    </motion.div>
  )
}

function HudBtn({ children, onClick, label, active }: { children: React.ReactNode; onClick: () => void; label: string; active?: boolean }) {
  return (
    <button type="button" onClick={onClick} aria-label={label} title={label} className={`flex h-10 min-w-10 items-center justify-center gap-1.5 rounded-full px-2.5 transition hover:bg-white/12 ${active ? 'bg-white/15' : ''}`}>
      {children}
    </button>
  )
}
function Menu({ children }: { children: React.ReactNode }) {
  return <div className="glass glass-strong absolute bottom-full right-0 mb-3 min-w-36 rounded-[20px] p-1.5">{children}</div>
}
function MenuItem({ children, onClick, active }: { children: React.ReactNode; onClick: () => void; active?: boolean }) {
  return (
    <button type="button" onClick={onClick} className="flex w-full items-center justify-between gap-4 rounded-[14px] px-3 py-1.5 text-left text-sm hover:bg-white/10">
      {children}{active && <Check className="h-4 w-4 text-gold" />}
    </button>
  )
}
