import type { ReactNode } from 'react'
import type { Title } from '../../lib/types'
import { DramaRow as Row } from '../drama/DramaRow'
import { CardSkeletons } from './MovieCard'

export function MovieRow({ title, items, card }: { title: string; items?: Title[]; card: (m: Title) => ReactNode }) {
  if (items) return <Row title={title} count={items.length}>{items.map(card)}</Row>
  return (
    <div role="status" aria-label={`Loading ${title}`} className="px-5 pb-6 sm:px-10 lg:px-14">
      <h2 className="mb-6 text-lg font-semibold tracking-tight text-white/50 sm:text-xl">{title}</h2>
      <div className="flex gap-3 overflow-hidden sm:gap-4"><CardSkeletons /></div>
    </div>
  )
}
