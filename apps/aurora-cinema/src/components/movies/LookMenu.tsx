import { Sparkles } from 'lucide-react'
import { LOOKS, type Look } from '../../lib/movies/looks'

/** Picks a picture enhancement. */
export function LookMenu({ look, onLook }: { look: Look; onLook: (l: Look) => void }) {
  return (
    <label className={`glass flex items-center gap-2 rounded-full py-2 pl-4 pr-2 text-sm font-semibold focus-within:ring-2 focus-within:ring-white ${look === 'off' ? '' : 'text-gold'}`}>
      <Sparkles className="h-4 w-4 shrink-0" />
      <span className="sr-only">Picture enhancement</span>
      <select value={look} onChange={(e) => { onLook(e.target.value as Look); e.target.blur() }} className="max-w-36 bg-transparent py-0.5 outline-none [&>option]:bg-[#0d0f15] [&>option]:text-white">
        {(Object.keys(LOOKS) as Look[]).map((l) => <option key={l} value={l}>Picture: {LOOKS[l].name}</option>)}
      </select>
    </label>
  )
}

/** The sharpening the looks refer to. It works on the picture at the size it is shown, so small videos gain the most. */
export function LookFilters() {
  return (
    <svg aria-hidden width="0" height="0" className="absolute" colorInterpolationFilters="sRGB">
      <filter id="auri-sharp" x="0" y="0" width="100%" height="100%">
        <feConvolveMatrix order="3" kernelMatrix="0 -0.45 0 -0.45 2.8 -0.45 0 -0.45 0" edgeMode="duplicate" preserveAlpha="true" />
      </filter>
      {/* Softens grain first, then brings the edges back. */}
      <filter id="auri-restore" x="0" y="0" width="100%" height="100%">
        <feGaussianBlur stdDeviation="0.7" edgeMode="duplicate" result="soft" />
        <feGaussianBlur in="soft" stdDeviation="1.6" edgeMode="duplicate" result="softer" />
        <feComposite in="soft" in2="softer" operator="arithmetic" k1="0" k2="1.9" k3="-0.9" k4="0" />
      </filter>
    </svg>
  )
}
