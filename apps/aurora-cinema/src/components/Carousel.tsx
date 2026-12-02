import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useRef, useState, useEffect } from 'react'
import type { Row, Title } from '../lib/types'
import { PosterCard } from './PosterCard'

interface Props {
  row: Row
  onOpen: (t: Title) => void
  onFocusTitle?: (t: Title) => void
}

export function Carousel({ row, onOpen, onFocusTitle }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  const [edges, setEdges] = useState({ start: true, end: false })
  const update = () => {
    const el = ref.current
    if (!el) return
    setEdges({ start: el.scrollLeft < 8, end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 8 })
  }
  useEffect(update, [row.items.length])
  const scroll = (dir: 1 | -1) => ref.current?.scrollBy({ left: dir * ref.current.clientWidth * 0.85, behavior: 'smooth' })

  if (!row.items.length) return null
  return (
    <section className="group/row relative" aria-label={row.title}>
      <div className="mb-3 flex items-end justify-between px-5 sm:px-10 lg:px-14">
        <div>
          <h2 className="text-lg font-semibold tracking-tight sm:text-xl">{row.title}</h2>
          {row.subtitle && <p className="text-xs text-white/50 sm:text-sm">{row.subtitle}</p>}
        </div>
        <div className="hidden gap-2 sm:flex">
          <button type="button" aria-label={`Scroll ${row.title} left`} disabled={edges.start} onClick={() => scroll(-1)} className="glass grid h-9 w-9 place-items-center rounded-full transition disabled:opacity-30">
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button type="button" aria-label={`Scroll ${row.title} right`} disabled={edges.end} onClick={() => scroll(1)} className="glass grid h-9 w-9 place-items-center rounded-full transition disabled:opacity-30">
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>
      <div
        ref={ref}
        onScroll={update}
        className="no-scrollbar flex snap-x snap-mandatory gap-3 overflow-x-auto scroll-px-5 px-5 pb-8 pt-3 sm:gap-4 sm:scroll-px-10 sm:px-10 lg:scroll-px-14 lg:px-14"
      >
        {row.items.map((t, i) => (
          <PosterCard key={`${t.type}:${t.id}`} title={t} variant={row.variant} rank={i + 1} onOpen={onOpen} onFocusTitle={onFocusTitle} />
        ))}
      </div>
    </section>
  )
}
