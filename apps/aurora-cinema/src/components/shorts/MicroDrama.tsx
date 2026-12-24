import { Loader2 } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useLibrary } from '../../lib/library'
import { useRefresh } from '../../lib/refresh'
import { copyText } from '../../lib/share'
import { CATEGORIES, getShorts, isWhole, labelOf, type ShortVideo } from '../../lib/shorts/api'
import { useMine } from '../../lib/shorts/mine'
import { placedIds, placeOf } from '../../lib/shorts/places'
import { PUBLIC_URL } from '../../lib/supabase'
import { Browse, WHOLE } from './Browse'
import { Reel } from './Reel'
import { MineSheet } from './Sheets'
import { useFeed, type Mode } from './useFeed'

interface Props {
  category: string | undefined
  /** The drama that is open in the reel. Without one, there are many to choose from. */
  drama: string | undefined
  covered: boolean
  onPath: (path: string, how: 'open' | 'replace' | 'back') => void
  onAccount: () => void
}
const HOME = CATEGORIES[0].id
const NOTHING: Mode = { key: 'nothing', sources: [] }
/** The list the reel goes on through, and where it starts. */
interface Open { from: 'main' | 'whole' | 'picked'; id: string; at?: number; n: number }

export function MicroDrama({ category, drama, covered, onPath, onAccount }: Props) {
  const { session, online } = useLibrary()
  const cat = labelOf(category ?? '') ? category! : HOME
  const playing = drama && /^[\w-]{11}$/.test(drama) ? drama : null

  /* ---------- short messages ---------- */
  const [toast, setToast] = useState('')
  const timer = useRef(0)
  const say = useCallback((text: string) => { setToast(text); clearTimeout(timer.current); timer.current = window.setTimeout(() => setToast(''), 5000) }, [])
  useEffect(() => () => clearTimeout(timer.current), [])

  /* ---------- the lists ---------- */
  const mine = useMine(session, say)
  const follows = useRef(mine.follows)
  useEffect(() => { follows.current = mine.follows })
  const [typed, setTyped] = useState('')
  const [q, setQ] = useState('')
  const home = !q && cat === HOME
  // For You starts again once the followed categories are known, but never while one of its dramas is playing.
  const [mixed, setMixed] = useState(false)
  const mix = mine.ready && mine.follows.length > 0
  useEffect(() => { if (!playing) setMixed(mix) }, [mix, playing])
  const mode = useMemo<Mode>(() => {
    if (q) return { key: `q:${q}`, sources: [{ q }] }
    // For You also takes turns with the categories a person follows.
    const also = cat === HOME ? follows.current.filter((f) => labelOf(f) && f !== cat && f !== WHOLE).map((category) => ({ category })) : []
    return { key: cat, sources: [{ category: cat }, ...also] }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, cat, mixed && cat === HOME])
  const main = useFeed(mode, say)
  const [seenHome, setSeenHome] = useState(home)
  useEffect(() => { if (home) setSeenHome(true) }, [home])
  const whole = useFeed(useMemo<Mode>(() => (seenHome ? { key: WHOLE, sources: [{ category: WHOLE }] } : NOTHING), [seenHome]), say)
  const [renewed, setRenewed] = useState(0)
  useRefresh(() => { main.again(!q); if (home) { whole.again(true); setRenewed((n) => n + 1) } })
  const [pickedMode, setPickedMode] = useState(NOTHING)
  const picked = useFeed(pickedMode, say)

  /* ---------- the reel ---------- */
  const [open, setOpen] = useState<Open | null>(null)
  const show = (v: ShortVideo, from: Open['from'], first: ShortVideo[] = [], at?: number) => {
    const n = Date.now()
    setToast('') // about another drama
    if (from === 'picked') setPickedMode({ key: `picked:${n}`, sources: [{ category: isWhole(v) ? WHOLE : cat === WHOLE ? HOME : cat }], first: [v, ...first] })
    setOpen({ from, id: v.videoId, at, n })
    onPath(`micro/${cat}/${v.videoId}`, playing ? 'replace' : 'open')
  }
  // From a shared link, or after a refresh: only the id is known.
  const path = useRef(onPath)
  useEffect(() => { path.current = onPath })
  const known = !!open
  useEffect(() => {
    if (!playing) return setOpen(null)
    if (known) return
    let alive = true
    const none = (text: string) => { if (alive) { say(text); path.current(`micro/${cat}`, 'replace') } }
    getShorts([playing]).then(([v]) => {
      if (!v) return none('That drama isn’t available any more.')
      if (!alive) return
      const n = Date.now()
      setPickedMode({ key: `picked:${n}`, sources: [{ category: isWhole(v) ? WHOLE : cat === WHOLE ? HOME : cat }], first: [v] })
      setOpen({ from: 'picked', id: v.videoId, n })
    }, () => none('That drama couldn’t be opened.'))
    return () => { alive = false }
  }, [playing, known, cat, say])
  const feed = open?.from === 'whole' ? whole : open?.from === 'picked' ? picked : main
  // A picked list arrives a moment after the pick. Once it has, the reel stays, even if that video turns out not to play.
  const [ready, setReady] = useState(0)
  const has = !!open && feed.videos.some((v) => v.videoId === open.id)
  useEffect(() => { if (has) setReady(open!.n) }, [has, open])

  /* ---------- continue watching ---------- */
  const [sheet, setSheet] = useState(false)
  const [going, setGoing] = useState<{ v: ShortVideo; at: number }[]>([])
  const watched = useRef(mine.watched)
  useEffect(() => { watched.current = mine.watched })
  useEffect(() => {
    if (playing || !home) return // looked up again each time the reel closes
    const at = new Map(placedIds().map((id) => [id, placeOf(id)]))
    for (const w of watched.current) if (!w.finished && w.position > 3 && !at.has(w.id)) at.set(w.id, w.position)
    const ids = [...at.keys()].slice(0, 12)
    if (!ids.length) return setGoing([])
    let alive = true
    getShorts(ids).then((all) => { if (alive) setGoing(all.map((v) => ({ v, at: at.get(v.videoId)! }))) }, () => { /* the rest of the page is enough */ })
    return () => { alive = false }
  }, [playing, home, mine.ready, renewed])

  /* ---------- buttons ---------- */
  const signedIn = (what: string) => { if (session) return true; say(`Sign in to ${what}.`); onAccount(); return false }
  const WHY = { likes: 'like dramas', saves: 'save dramas', follows: 'follow categories' }
  const toggle = (list: 'likes' | 'saves' | 'follows', key: string) => { if (signedIn(WHY[list])) void mine.toggle(list, key) }
  const share = async (v: ShortVideo) => {
    // The Android app runs from a private address, so its links use the public one.
    const site = location.hostname === 'appassets.androidplatform.net' ? PUBLIC_URL : `${location.origin}${location.pathname}`
    const url = `${site}?drama=${v.videoId}`
    say((await copyText(url)) ? 'Link copied' : url)
  }

  /* ---------- window ---------- */
  useEffect(() => {
    const before = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = before }
  }, [])
  const leave = useCallback(() => path.current('', 'back'), [])
  useEffect(() => {
    if (playing || covered) return
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape' && (e.target as HTMLElement)?.tagName !== 'INPUT') { if (sheet) setSheet(false); else leave() } }
    addEventListener('keydown', k)
    return () => removeEventListener('keydown', k)
  }, [playing, covered, sheet, leave])

  return createPortal(
    <div role="region" aria-label="Micro Drama" className="fixed inset-0 z-[45] overflow-hidden bg-obsidian text-white">
      {/* Stays under the reel, so the list and its place are as they were on the way back. */}
      <Browse category={cat} q={q} typed={typed} feed={main} whole={whole} going={going} follows={mine.follows} online={online} toast={toast} behind={!!playing || sheet}
        onType={setTyped} onSearch={(t) => { setTyped(t); setQ(t) }} onCategory={(c) => { setQ(''); setTyped(''); onPath(`micro/${c}`, 'replace') }} onFollow={(c) => toggle('follows', c)}
        onPick={(v, from) => (from === 'going' ? show(v, 'picked', going.filter((g) => g.v !== v && isWhole(g.v) === isWhole(v)).map((g) => g.v), going.find((g) => g.v === v)?.at) : show(v, from))}
        onMine={() => { if (signedIn('see your saved dramas')) setSheet(true) }} onBack={leave} />
      {sheet && !playing && <MineSheet saves={mine.saves} likes={mine.likes} watched={mine.watched} onClose={() => setSheet(false)} onPick={(x, all, at) => { setSheet(false); show(x, 'picked', all.slice(all.indexOf(x) + 1), at) }} />}
      {!playing && <p role="status" className={`pointer-events-none absolute inset-x-4 bottom-[max(1.25rem,env(safe-area-inset-bottom))] z-20 mx-auto max-w-sm rounded-full bg-white px-4 py-2.5 text-center text-xs font-semibold text-black transition-opacity ${toast ? '' : 'opacity-0'}`}>{toast}</p>}
      {playing && (open && ready === open.n
        ? <Reel key={open.n} feed={feed} start={open.id} startAt={open.at} mine={mine} toast={toast} covered={covered} say={say} onToggle={toggle} onShare={(v) => void share(v)} onBack={() => onPath(`micro/${cat}`, 'back')} />
        : <div role="status" aria-label="Opening the drama" className="absolute inset-0 z-10 grid place-items-center bg-black"><Loader2 className="h-9 w-9 animate-spin text-white/70" /></div>)}
    </div>,
    document.body,
  )
}
