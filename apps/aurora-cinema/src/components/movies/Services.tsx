import { ExternalLink } from 'lucide-react'
import { officialServices } from '../../lib/movies/sourceFinder'

/** Buttons to the official services. They open inside the Android app, and in a new tab on the website. */
export function Services({ movie, only }: { movie: Parameters<typeof officialServices>[0]; only?: 'free' }) {
  const all = officialServices(movie).filter((s) => !only || s.free)
  return (
    <div className="flex flex-wrap gap-2.5">
      {all.map((s) => (
        <a key={s.name} href={s.url} target="_blank" rel="noopener noreferrer" className={`flex items-center gap-2 rounded-full px-4 py-2.5 text-sm font-semibold outline-none focus-visible:ring-2 focus-visible:ring-white ${s.free ? 'bg-emerald-500 text-black' : 'glass'}`}>
          {s.label} <ExternalLink className="h-3.5 w-3.5 opacity-70" />
        </a>
      ))}
    </div>
  )
}
