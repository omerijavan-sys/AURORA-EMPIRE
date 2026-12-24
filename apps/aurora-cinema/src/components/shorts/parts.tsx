import { RefreshCw } from 'lucide-react'
import type { ReactNode } from 'react'

/* Small pieces the browse page and the reel share. */
export function Round({ label, disabled, on, sound, onClick, children }: { label: string; /** Decides about sound or playing: see lib/sound. */ sound?: boolean; disabled?: boolean; on?: boolean; onClick: () => void; children: ReactNode }) {
  return <button type="button" data-sound={sound || undefined} aria-label={label} aria-pressed={on} title={label} disabled={disabled} onClick={onClick} className="grid h-11 w-11 shrink-0 place-items-center rounded-full outline-none transition hover:bg-white/10 focus-visible:ring-2 focus-visible:ring-white active:scale-90 disabled:opacity-30">{children}</button>
}
export function Note({ text, button, onClick }: { text: string; button: string; onClick: () => void }) {
  return <div className="flex max-w-xs flex-col items-center gap-4 text-center"><p className="text-sm text-white/75">{text}</p><button type="button" onClick={onClick} className="flex items-center gap-2 rounded-full bg-white px-5 py-2 text-sm font-semibold text-black"><RefreshCw className="h-4 w-4" /> {button}</button></div>
}
