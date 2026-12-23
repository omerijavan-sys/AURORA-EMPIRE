import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'

/** A titled row that scrolls sideways and snaps to its cards. */
export function DramaRow({ title, count, children }: { title: string; count: number; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const [edges, setEdges] = useState({ start: true, end: false })
  const update = () => {
    const el = ref.current
    if (el) setEdges({ start: el.scrollLeft < 8, end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 8 })
  }
  useEffect(update, [count])
  const scroll = (dir: 1 | -1) => ref.current?.scrollBy({ left: dir * ref.current.clientWidth * 0.85, behavior: 'smooth' })

  if (!count) return null
  return (
    <section aria-label={title}>
      <div className="mb-3 flex items-end justify-between px-5 sm:px-10 lg:px-14">
        <h2 className="text-lg font-semibold tracking-tight sm:text-xl">{title}</h2>
        <div className="hidden gap-2 sm:flex">
          <button type="button" aria-label={`Scroll ${title} left`} disabled={edges.start} onClick={() => scroll(-1)} className="glass grid h-9 w-9 place-items-center rounded-full transition disabled:opacity-30"><ChevronLeft className="h-4 w-4" /></button>
          <button type="button" aria-label={`Scroll ${title} right`} disabled={edges.end} onClick={() => scroll(1)} className="glass grid h-9 w-9 place-items-center rounded-full transition disabled:opacity-30"><ChevronRight className="h-4 w-4" /></button>
        </div>
      </div>
      <div ref={ref} onScroll={update} className="no-scrollbar flex snap-x snap-mandatory gap-3 overflow-x-auto scroll-px-5 px-5 pb-6 pt-3 sm:gap-4 sm:scroll-px-10 sm:px-10 lg:scroll-px-14 lg:px-14">
        {children}
      </div>
    </section>
  )
}
