import { ExternalLink, RadioTower, RefreshCw, VolumeX } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { LiveFrame, type LiveError, type LiveState } from '../components/live/LiveFrame'
import { CHANNELS, onYouTube, REGIONS, SCHEDULE_LABEL, type Channel, type Region } from '../lib/live/channels'

interface Props {
  /** What follows "#live/" in the address: a channel's slug, or "". */
  path: string
  onPath: (path: string, how: 'open' | 'replace' | 'back') => void
}

const LAST = 'auri:live:last'

export function LiveTV({ path, onPath }: Props) {
  const [region, setRegion] = useState<Region | 'All'>('All')
  const last = useMemo(() => { try { return localStorage.getItem(LAST) ?? '' } catch { return '' } }, [])
  const channel = CHANNELS.find((c) => c.slug === path) ?? CHANNELS.find((c) => c.slug === last) ?? CHANNELS[0]
  useEffect(() => { try { localStorage.setItem(LAST, channel.slug) } catch { /* private mode */ } }, [channel.slug])

  const shown = region === 'All' ? CHANNELS : CHANNELS.filter((c) => c.region === region)
  const pick = (c: Channel) => {
    onPath(c.slug, path ? 'replace' : 'open')
    scrollTo({ top: 0, behavior: 'smooth' })
  }

  return (
    <div className="px-4 pb-10 pt-24 sm:px-8 sm:pt-28 lg:px-14">
      <header className="mb-5 flex items-end justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight sm:text-3xl"><RadioTower className="h-6 w-6 text-crimson" /> Live TV</h1>
          <p className="mt-1 text-sm text-white/60">{CHANNELS.length} free channels, streamed live by the broadcasters themselves.</p>
        </div>
      </header>

      <section aria-label={`${channel.name} live`} className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
        <Stage key={channel.slug} channel={channel} />

        <aside className="hidden lg:block">
          <h3 className="mb-3 text-sm font-semibold text-white/70">Up next</h3>
          <div className="flex flex-col gap-2">
            {CHANNELS.filter((c) => c.slug !== channel.slug && c.region === channel.region).concat(CHANNELS.filter((c) => c.region !== channel.region)).slice(0, 5).map((c) => (
              <button key={c.slug} type="button" onClick={() => pick(c)} className="glass-thin flex items-center gap-3 rounded-2xl p-2 text-left transition hover:bg-white/10">
                <Logo channel={c} small />
                <span className="min-w-0"><span className="block truncate text-sm font-medium">{c.name}</span><span className="block text-xs text-white/55">{SCHEDULE_LABEL[c.schedule]}</span></span>
              </button>
            ))}
          </div>
        </aside>
      </section>

      <div className="no-scrollbar -mx-4 mt-8 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:px-0" role="group" aria-label="Filter channels">
        {(['All', ...REGIONS] as const).map((r) => (
          <button key={r} type="button" aria-pressed={region === r} onClick={() => setRegion(r)}
            className={`shrink-0 rounded-full px-4 py-2 text-sm font-medium transition ${region === r ? 'bg-white text-black' : 'glass-thin text-white/80'}`}>
            {r === 'Kenya' ? '🇰🇪 Kenya' : r}
          </button>
        ))}
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
        {shown.map((c) => (
          <button key={c.slug} type="button" onClick={() => pick(c)} aria-current={c.slug === channel.slug ? 'true' : undefined} aria-label={`${c.name}, ${SCHEDULE_LABEL[c.schedule]}`}
            className={`group overflow-hidden rounded-[20px] text-left outline-none transition focus-visible:ring-2 focus-visible:ring-white ${c.slug === channel.slug ? 'ring-2 ring-crimson' : ''}`}>
            <div className="relative grid aspect-video place-items-center" style={{ background: `linear-gradient(135deg, ${c.colors[0]}, ${c.colors[1]})` }}>
              <span className="text-2xl font-black tracking-tight text-white drop-shadow-[0_2px_8px_rgba(0,0,0,0.4)] transition group-hover:scale-105 sm:text-3xl">{c.short}</span>
              <span className="absolute left-2 top-2"><LiveBadge channel={c} /></span>
            </div>
            <div className="glass-thin rounded-b-[20px] px-3 py-2">
              <span className="block truncate text-sm font-medium">{c.name}</span>
              <span className="block truncate text-xs text-white/55">{c.region}</span>
            </div>
          </button>
        ))}
      </div>

      <p className="mt-8 max-w-2xl text-xs leading-relaxed text-white/45">
        Every channel here is streamed free by its owner on its official YouTube channel and plays in YouTube’s own player. Some only go live at news times or for events. Some channels can’t be shown in every country.
      </p>
    </div>
  )
}

/** The player and what's under it. Each channel gets its own, so a channel that wasn't live doesn't carry over. */
function Stage({ channel }: { channel: Channel }) {
  const [state, setState] = useState<LiveState>('loading')
  const [error, setError] = useState<LiveError | null>(null)
  const [muted, setMuted] = useState(false)
  const [tries, setTries] = useState(0)
  const retry = () => { setError(null); setState('loading'); setTries((n) => n + 1) }
  return (
        <div>
          <div className="relative aspect-video overflow-hidden rounded-[24px] bg-black shadow-[0_30px_80px_-30px_rgba(0,0,0,0.9)]">
            {!error && <LiveFrame key={`${channel.slug}:${tries}`} channel={channel} onState={setState} onError={setError} onSound={(on) => setMuted(!on)} />}
            {!error && state === 'loading' && (
              <div className="pointer-events-none absolute inset-0 grid place-items-center"><span className="h-10 w-10 animate-spin rounded-full border-2 border-white/20 border-t-white" /></div>
            )}
            {error && (
              <div className="absolute inset-0 grid place-items-center p-6 text-center" style={{ background: `linear-gradient(135deg, ${channel.colors[0]}55, ${channel.colors[1]}55), #07080c` }}>
                <div className="max-w-sm">
                  <p className="text-lg font-semibold">{error === 'off' ? `${channel.name} isn’t live right now` : 'YouTube didn’t answer'}</p>
                  <p className="mt-1 text-sm text-white/70">
                    {error === 'off'
                      ? channel.schedule === 'always' ? 'It may be between streams, or it only plays on YouTube itself.' : `${SCHEDULE_LABEL[channel.schedule]}. Try again later, or pick another channel.`
                      : 'Check your connection and try again.'}
                  </p>
                  <div className="mt-4 flex flex-wrap justify-center gap-2">
                    <button type="button" onClick={retry} className="flex items-center gap-2 rounded-full bg-white px-4 py-2 text-sm font-semibold text-black"><RefreshCw className="h-4 w-4" /> Try again</button>
                    <a href={onYouTube(channel)} target="_blank" rel="noreferrer" className="glass flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold"><ExternalLink className="h-4 w-4" /> Watch on YouTube</a>
                  </div>
                </div>
              </div>
            )}
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2">
            <h2 className="text-xl font-semibold">{channel.name}</h2>
            <LiveBadge channel={channel} />
            {muted && !error && <span className="flex items-center gap-1 text-xs text-white/60"><VolumeX className="h-3.5 w-3.5" /> Tap anywhere for sound</span>}
          </div>
          <p className="mt-1 text-sm text-white/65">{channel.about}</p>
        </div>
  )
}

function LiveBadge({ channel }: { channel: Channel }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-black/55 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-white backdrop-blur">
      <span className={`h-1.5 w-1.5 rounded-full ${channel.schedule === 'always' ? 'animate-pulse bg-crimson' : 'bg-white/70'}`} />
      {SCHEDULE_LABEL[channel.schedule]}
    </span>
  )
}

function Logo({ channel, small }: { channel: Channel; small?: boolean }) {
  return (
    <span className={`grid shrink-0 place-items-center rounded-xl font-black text-white ${small ? 'h-10 w-16 text-sm' : 'h-14 w-24 text-lg'}`} style={{ background: `linear-gradient(135deg, ${channel.colors[0]}, ${channel.colors[1]})` }}>
      {channel.short}
    </span>
  )
}
