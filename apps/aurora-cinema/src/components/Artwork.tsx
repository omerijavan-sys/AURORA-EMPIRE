import { useState } from 'react'
import { IMG } from '../lib/images'
import type { Title } from '../lib/types'

interface Props {
  title: Title
  kind: 'poster' | 'backdrop'
  size?: Parameters<typeof IMG>[1]
  className?: string
  eager?: boolean
}

/** Sharp, unblurred artwork. When an image is missing or fails, renders designed title art instead. */
export function Artwork({ title, kind, size, className = '', eager }: Props) {
  const path = kind === 'poster' ? title.poster : title.backdrop ?? title.poster
  const src = IMG(path, size ?? (kind === 'poster' ? 'w342' : 'w1280'))
  const [failed, setFailed] = useState(false)
  const usingPosterAsBackdrop = kind === 'backdrop' && !title.backdrop && !!title.poster

  if (!src || failed) return <TitleArt title={title} kind={kind} className={className} />
  return (
    <div className={`relative overflow-hidden bg-[#0d0f15] ${className}`}>
      {usingPosterAsBackdrop && (
        <img src={src} alt="" aria-hidden className="absolute inset-0 h-full w-full scale-110 object-cover opacity-50 blur-2xl" />
      )}
      <img
        src={src}
        alt={title.title}
        loading={eager ? 'eager' : 'lazy'}
        decoding="async"
        onError={() => setFailed(true)}
        className={`relative h-full w-full ${usingPosterAsBackdrop ? 'object-contain object-right' : 'object-cover'}`}
      />
    </div>
  )
}

export function TitleArt({ title, kind, className = '' }: { title: Title; kind: 'poster' | 'backdrop'; className?: string }) {
  const a = title.accent
  return (
    <div
      className={`relative flex overflow-hidden ${kind === 'poster' ? 'items-end p-4' : 'items-end p-8'} ${className}`}
      style={{
        background: `radial-gradient(120% 90% at 85% 0%, color-mix(in oklab, ${a} 85%, white 10%) 0%, transparent 55%), radial-gradient(90% 80% at 0% 100%, color-mix(in oklab, ${a} 60%, black) 0%, transparent 60%), linear-gradient(160deg, #141722 0%, #07080c 100%)`,
      }}
      role="img"
      aria-label={title.title}
    >
      <div className="pointer-events-none absolute inset-0 opacity-[0.18] mix-blend-overlay" style={{ backgroundImage: 'repeating-linear-gradient(115deg, rgba(255,255,255,.5) 0 1px, transparent 1px 7px)' }} />
      <div className="pointer-events-none absolute -right-6 -top-6 h-2/3 w-2/3 rounded-full blur-3xl" style={{ background: a, opacity: 0.35 }} />
      {kind === 'poster' && <div className="relative">
        <div className="mb-1 text-[10px] font-semibold uppercase tracking-[0.28em] text-white/55">{title.type === 'tv' ? 'Series' : 'Film'} · {title.year ?? ''}</div>
        <div className={`font-semibold leading-[1.02] tracking-tight text-white text-balance ${kind === 'poster' ? 'text-xl' : 'text-4xl md:text-6xl'}`}>{title.title}</div>
        <div className="mt-2 text-[11px] text-white/60">{title.genres.slice(0, 2).join(' · ')}</div>
      </div>}
    </div>
  )
}
