import { AnimatePresence, motion } from 'framer-motion'
import { Check, ChevronDown, FolderPlus, Loader2, Play, Plus, Star, Tv, Users, X, ExternalLink } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { formatRuntime, IMG, initials, region, ytThumb } from '../lib/images'
import { useLibrary } from '../lib/library'
import { getDetail, getSeason } from '../lib/tmdb'
import type { Season, Title, TitleDetail } from '../lib/types'
import { Artwork } from './Artwork'
import { FormatBadge, Pill } from './Pill'
import { PosterCard } from './PosterCard'
import { findFree, type FreeSource } from '../lib/free'
import { FreePlayer } from './FreePlayer'

interface Props {
  title: Title
  onClose: () => void
  onOpen: (t: Title) => void
  onPlay: (t: Title, videoKey?: string, label?: string) => void
  onParty: (t: Title) => void
}

type Tab = 'overview' | 'episodes' | 'cast' | 'videos' | 'similar'

export function DetailSheet({ title, onClose, onOpen, onPlay, onParty }: Props) {
  const [d, setD] = useState<TitleDetail | null>(null)
  const [tab, setTab] = useState<Tab>('overview')
  const { inWatchlist, toggleWatchlist, collections, createCollection, toggleInCollection } = useLibrary()
  const [colOpen, setColOpen] = useState(false)
  const [newCol, setNewCol] = useState('')
  const [free, setFree] = useState<FreeSource | null>(null)
  const [freeOpen, setFreeOpen] = useState(false)
  useEffect(() => { let a = true; setFree(null); findFree(title).then((f) => a && setFree(f)); return () => { a = false } }, [title])

  useEffect(() => {
    let alive = true
    setD(null)
    setTab('overview')
    getDetail(title.type, title.id, title).then((x) => alive && setD(x))
    return () => { alive = false }
  }, [title])

  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    addEventListener('keydown', k)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { removeEventListener('keydown', k); document.body.style.overflow = prev }
  }, [onClose])

  const t: Title = d ?? title
  const saved = inWatchlist(t)
  const tabs = useMemo(() => {
    const list: { id: Tab; label: string }[] = [{ id: 'overview', label: 'Overview' }]
    if (t.type === 'tv' && d?.seasons?.length) list.push({ id: 'episodes', label: 'Episodes' })
    list.push({ id: 'cast', label: 'Cast & Crew' })
    if (d?.videos.length) list.push({ id: 'videos', label: 'Trailers & Clips' })
    if (d?.similar.length) list.push({ id: 'similar', label: 'More Like This' })
    return list
  }, [t.type, d])

  const watchNowHref = d?.providersLink ?? `https://www.justwatch.com/${region.toLowerCase()}/search?q=${encodeURIComponent(t.title)}`

  return (
    <>
    <motion.div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-6" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <motion.button type="button" aria-label="Close details" onClick={onClose} className="absolute inset-0 bg-black/60" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} />
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-label={t.title}
        initial={{ y: 60, opacity: 0, scale: 0.98 }}
        animate={{ y: 0, opacity: 1, scale: 1 }}
        exit={{ y: 40, opacity: 0, scale: 0.98 }}
        transition={{ type: 'spring', stiffness: 220, damping: 28 }}
        className="glass glass-strong relative z-10 flex max-h-[94svh] w-full max-w-5xl flex-col overflow-hidden rounded-t-[34px] sm:rounded-[34px]"
      >
        <div className="no-scrollbar overflow-y-auto">
          {/* Sharp backdrop header */}
          <div className="relative aspect-[16/9] max-h-[52svh] w-full overflow-hidden sm:aspect-[21/9]">
            <Artwork title={t} kind="backdrop" size="w1280" eager className="absolute inset-0 h-full w-full" />
            <div className="absolute inset-0 bg-gradient-to-t from-[#0c0d12] via-[#0c0d12]/30 to-transparent" />
            <button type="button" onClick={onClose} aria-label="Close" className="glass absolute right-4 top-4 grid h-10 w-10 place-items-center rounded-full">
              <X className="h-4 w-4" />
            </button>
            <div className="absolute inset-x-5 bottom-4 sm:inset-x-8 sm:bottom-6">
              <div className="mb-2 flex flex-wrap gap-2">
                {t.rating > 0 && <Pill><Star className="h-3 w-3 fill-gold text-gold" />{t.rating.toFixed(1)}{t.votes ? ` · ${Intl.NumberFormat('en', { notation: 'compact' }).format(t.votes)} votes` : ''}</Pill>}
                {t.year && <Pill>{t.year}</Pill>}
                {t.certification && <Pill>{t.certification}</Pill>}
                {t.type === 'movie' && formatRuntime(t.runtime) && <Pill>{formatRuntime(t.runtime)}</Pill>}
                {t.type === 'tv' && (d?.seasons?.length || t.seasonsCount) ? <Pill><Tv className="h-3 w-3" />{d?.seasons?.length ?? t.seasonsCount} Seasons</Pill> : null}
                {t.badges?.map((b) => <span key={b} className="glass-thin rounded-full px-2 py-1"><FormatBadge label={b} /></span>)}
              </div>
              <h2 className="text-balance text-3xl font-bold tracking-tight sm:text-5xl">{t.title}</h2>
            </div>
          </div>

          <div className="px-5 pb-8 sm:px-8">
            {/* Actions */}
            <div className="mt-2 flex flex-wrap items-center gap-2.5">
              {free && (
                <button type="button" onClick={() => setFreeOpen(true)} className="cta-led flex items-center gap-2 rounded-full px-6 py-3 text-sm font-semibold">
                  <Play className="h-4 w-4 fill-white" /> Watch Free
                </button>
              )}
              <a href={watchNowHref} target="_blank" rel="noreferrer" className={`${free ? 'glass' : 'cta-led'} flex items-center gap-2 rounded-full px-6 py-3 text-sm font-semibold`}>
                <Play className="h-4 w-4 fill-white" /> Watch Now <ExternalLink className="h-3.5 w-3.5 opacity-80" />
              </a>
              <button type="button" disabled={!d?.videos.length && !t.trailer} onClick={() => onPlay(t)} className="glass flex items-center gap-2 rounded-full px-5 py-3 text-sm font-semibold disabled:opacity-40">
                <Play className="h-4 w-4" /> Trailer
              </button>
              <button type="button" onClick={() => toggleWatchlist(t)} aria-pressed={saved} className="glass flex items-center gap-2 rounded-full px-5 py-3 text-sm font-semibold">
                {saved ? <Check className="h-4 w-4" /> : <Plus className="h-4 w-4" />} {saved ? 'Saved' : 'Watchlist'}
              </button>
              <button type="button" disabled={!d?.videos.length && !t.trailer} onClick={() => onParty(t)} className="glass flex items-center gap-2 rounded-full px-5 py-3 text-sm font-semibold disabled:opacity-40">
                <Users className="h-4 w-4" /> Watch Party
              </button>
              <div className="relative">
                <button type="button" onClick={() => setColOpen((v) => !v)} aria-expanded={colOpen} className="glass flex items-center gap-2 rounded-full px-4 py-3 text-sm font-semibold">
                  <FolderPlus className="h-4 w-4" /> Collection <ChevronDown className={`h-3.5 w-3.5 transition ${colOpen ? 'rotate-180' : ''}`} />
                </button>
                <AnimatePresence>
                  {colOpen && (
                    <motion.div initial={{ opacity: 0, y: 6, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 6, scale: 0.97 }} className="glass glass-strong absolute left-0 top-full z-20 mt-2 w-64 rounded-[22px] p-2">
                      {collections.map((c) => {
                        const has = c.items.some((x) => x.id === t.id && x.type === t.type)
                        return (
                          <button key={c.id} type="button" onClick={() => toggleInCollection(c.id, t)} className="flex w-full items-center justify-between rounded-[14px] px-3 py-2 text-left text-sm hover:bg-white/10">
                            <span className="truncate">{c.name}</span>
                            {has && <Check className="h-4 w-4 text-gold" />}
                          </button>
                        )
                      })}
                      <form
                        className="mt-1 flex gap-1.5 border-t border-white/10 p-1 pt-2"
                        onSubmit={(e) => { e.preventDefault(); if (newCol.trim()) { createCollection(newCol, t); setNewCol('') } }}
                      >
                        <input value={newCol} onChange={(e) => setNewCol(e.target.value)} placeholder="New collection…" className="min-w-0 flex-1 rounded-full bg-white/10 px-3 py-1.5 text-sm outline-none placeholder:text-white/40 focus:bg-white/15" />
                        <button type="submit" className="rounded-full bg-white px-3 text-xs font-semibold text-black">Add</button>
                      </form>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>

            {/* Tabs */}
            <div className="no-scrollbar mt-6 flex gap-1 overflow-x-auto">
              <div className="glass-thin flex gap-1 rounded-full p-1">
                {tabs.map((x) => (
                  <button key={x.id} type="button" onClick={() => setTab(x.id)} className="relative whitespace-nowrap rounded-full px-4 py-1.5 text-sm font-medium" aria-pressed={tab === x.id}>
                    {tab === x.id && <motion.span layoutId="detail-tab" className="absolute inset-0 rounded-full bg-white" transition={{ type: 'spring', stiffness: 380, damping: 30 }} />}
                    <span className={`relative ${tab === x.id ? 'text-black' : 'text-white/80'}`}>{x.label}</span>
                  </button>
                ))}
              </div>
            </div>

            {!d && (
              <div className="flex items-center gap-2 py-10 text-sm text-white/60"><Loader2 className="h-4 w-4 animate-spin" /> Loading details…</div>
            )}

            {d && tab === 'overview' && (
              <div className="mt-6 grid gap-8 lg:grid-cols-[1fr_18rem]">
                <div>
                  {d.tagline && <p className="mb-2 text-sm italic text-white/60">{d.tagline}</p>}
                  <p className="text-[15px] leading-relaxed text-white/85">{d.overview || 'No synopsis available yet.'}</p>
                  <div className="mt-4 flex flex-wrap gap-2">{d.genres.map((g) => <Pill key={g}>{g}</Pill>)}</div>
                  <div className="mt-6">
                    <h3 className="mb-3 text-sm font-semibold uppercase tracking-[0.18em] text-white/50">Starring</h3>
                    <PeopleStrip people={d.cast.slice(0, 8)} />
                  </div>
                </div>
                <aside>
                  <h3 className="mb-3 text-sm font-semibold uppercase tracking-[0.18em] text-white/50">Where to stream · {region}</h3>
                  {d.providers.length ? (
                    <div className="flex flex-wrap gap-2">
                      {d.providers.map((p) => (
                        <a key={p.name} href={watchNowHref} target="_blank" rel="noreferrer" className="glass-thin flex items-center gap-2 rounded-full py-1 pl-1 pr-3 text-xs font-medium hover:bg-white/15">
                          {p.logo ? <img src={IMG(p.logo, 'w92')!} alt="" className="h-6 w-6 rounded-full" /> : <span className="grid h-6 w-6 place-items-center rounded-full bg-gradient-to-br from-crimson to-gold text-[9px] font-bold">{initials(p.name)}</span>}
                          {p.name}
                          {p.kind !== 'stream' && <span className="text-white/50">· {p.kind}</span>}
                        </a>
                      ))}
                    </div>
                  ) : (
                    <p className="text-sm text-white/60">No streaming offers listed for your region yet.</p>
                  )}
                  <p className="mt-3 text-[11px] text-white/40">Streaming availability powered by JustWatch.</p>
                  {d.crew.length > 0 && (
                    <>
                      <h3 className="mb-2 mt-6 text-sm font-semibold uppercase tracking-[0.18em] text-white/50">Crew</h3>
                      <ul className="space-y-1.5 text-sm">
                        {d.crew.slice(0, 6).map((c) => (
                          <li key={c.name + c.role} className="flex justify-between gap-3"><span className="text-white/90">{c.name}</span><span className="text-right text-white/50">{c.role}</span></li>
                        ))}
                      </ul>
                    </>
                  )}
                </aside>
              </div>
            )}

            {d && tab === 'episodes' && d.seasons && <Episodes detail={d} href={watchNowHref} />}

            {d && tab === 'cast' && (
              <div className="mt-6 space-y-8">
                <div><h3 className="mb-3 text-sm font-semibold uppercase tracking-[0.18em] text-white/50">Cast</h3><PeopleGrid people={d.cast} /></div>
                {d.crew.length > 0 && <div><h3 className="mb-3 text-sm font-semibold uppercase tracking-[0.18em] text-white/50">Crew</h3><PeopleGrid people={d.crew} /></div>}
              </div>
            )}

            {d && tab === 'videos' && (
              <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {d.videos.slice(0, 12).map((v) => (
                  <button key={v.key} type="button" onClick={() => onPlay(t, v.key, v.name)} className="group text-left">
                    <div className="relative aspect-video overflow-hidden rounded-[18px] ring-1 ring-white/10">
                      <img src={ytThumb(v.key)} alt="" loading="lazy" className="h-full w-full object-cover transition duration-700 group-hover:scale-105" />
                      <div className="absolute inset-0 grid place-items-center bg-black/20 transition group-hover:bg-black/0">
                        <span className="glass grid h-12 w-12 place-items-center rounded-full"><Play className="h-5 w-5 fill-white" /></span>
                      </div>
                      <span className="glass-thin absolute left-2 top-2 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider">{v.type}</span>
                    </div>
                    <div className="mt-2 line-clamp-1 text-sm text-white/85">{v.name}</div>
                  </button>
                ))}
              </div>
            )}

            {d && tab === 'similar' && (
              <div className="no-scrollbar -mx-5 mt-4 flex gap-3 overflow-x-auto px-5 pb-4 pt-2 sm:-mx-8 sm:px-8">
                {d.similar.map((s) => <PosterCard key={`${s.type}:${s.id}`} title={s} onOpen={onOpen} />)}
              </div>
            )}
          </div>
        </div>
      </motion.div>
    </motion.div>
      <AnimatePresence>{freeOpen && free && <FreePlayer title={t.title} source={free} onClose={() => setFreeOpen(false)} />}</AnimatePresence>
    </>
  )
}

function Avatar({ name, profile, size = 'h-16 w-16' }: { name: string; profile?: string | null; size?: string }) {
  const [err, setErr] = useState(false)
  const src = IMG(profile, 'w185')
  return src && !err ? (
    <img src={src} alt={name} loading="lazy" onError={() => setErr(true)} className={`${size} rounded-full object-cover ring-1 ring-white/20`} />
  ) : (
    <span className={`${size} grid place-items-center rounded-full bg-gradient-to-br from-white/20 to-white/5 text-sm font-semibold ring-1 ring-white/20`}>{initials(name)}</span>
  )
}

function PeopleStrip({ people }: { people: TitleDetail['cast'] }) {
  if (!people.length) return <p className="text-sm text-white/50">Cast information isn't available yet.</p>
  return (
    <div className="no-scrollbar flex gap-4 overflow-x-auto pb-1">
      {people.map((p) => (
        <div key={p.name + p.role} className="w-20 shrink-0 text-center">
          <Avatar name={p.name} profile={p.profile} />
          <div className="mt-2 line-clamp-2 text-xs font-medium leading-tight">{p.name}</div>
          <div className="line-clamp-1 text-[11px] text-white/50">{p.role}</div>
        </div>
      ))}
    </div>
  )
}

function PeopleGrid({ people }: { people: TitleDetail['cast'] }) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
      {people.map((p) => (
        <div key={p.name + p.role} className="glass-thin flex items-center gap-3 rounded-[18px] p-2.5">
          <Avatar name={p.name} profile={p.profile} size="h-11 w-11" />
          <div className="min-w-0"><div className="truncate text-sm font-medium">{p.name}</div><div className="truncate text-xs text-white/50">{p.role}</div></div>
        </div>
      ))}
    </div>
  )
}

function Episodes({ detail, href }: { detail: TitleDetail; href: string }) {
  const seasons = detail.seasons!
  const [n, setN] = useState(seasons[0].number)
  const [season, setSeason] = useState<Season | null>(null)
  useEffect(() => {
    let alive = true
    setSeason(null)
    const fb = seasons.find((s) => s.number === n)
    getSeason(detail.id, n, fb).then((s) => alive && setSeason(s))
    return () => { alive = false }
  }, [n, detail.id, seasons])

  const eps = season?.episodes ?? (season ? Array.from({ length: season.episodeCount }, (_, i) => ({ number: i + 1, name: `Episode ${i + 1}`, runtime: detail.runtime })) : [])
  return (
    <div className="mt-6">
      <div className="no-scrollbar mb-4 flex gap-2 overflow-x-auto">
        {seasons.map((s) => (
          <button key={s.number} type="button" onClick={() => setN(s.number)} className={`shrink-0 rounded-full px-4 py-1.5 text-sm font-medium transition ${n === s.number ? 'bg-white text-black' : 'glass-thin text-white/80'}`}>
            {s.name}
          </button>
        ))}
      </div>
      {!season ? (
        <div className="flex items-center gap-2 py-6 text-sm text-white/60"><Loader2 className="h-4 w-4 animate-spin" /> Loading episodes…</div>
      ) : eps.length === 0 ? (
        <p className="text-sm text-white/60">Episode guide coming soon for this season.</p>
      ) : (
        <ol className="space-y-3">
          {eps.map((e) => (
            <li key={e.number}>
              <a
                href={href}
                target="_blank"
                rel="noreferrer"
                aria-label={`Watch S${n} E${e.number}: ${e.name}`}
                className="group flex w-full gap-4 rounded-[20px] p-2 text-left transition hover:bg-white/5"
              >
                <div className="relative aspect-video w-36 shrink-0 overflow-hidden rounded-[14px] ring-1 ring-white/10 sm:w-48">
                  {'still' in e && e.still ? (
                    <img src={IMG(e.still, 'w300')!} alt="" loading="lazy" className="h-full w-full object-cover" />
                  ) : (
                    <Artwork title={detail} kind="backdrop" size="w780" className="h-full w-full" />
                  )}
                  <span className="absolute inset-0 grid place-items-center opacity-0 transition group-hover:opacity-100"><span className="glass grid h-10 w-10 place-items-center rounded-full"><Play className="h-4 w-4 fill-white" /></span></span>
                </div>
                <div className="min-w-0 py-1">
                  <div className="text-xs font-semibold text-white/50">Episode {e.number}{e.runtime ? ` · ${formatRuntime(e.runtime)}` : ''}</div>
                  <div className="mt-0.5 line-clamp-1 font-medium">{e.name}</div>
                  {'overview' in e && e.overview && <p className="mt-1 line-clamp-2 text-sm text-white/60">{e.overview}</p>}
                </div>
              </a>
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}
