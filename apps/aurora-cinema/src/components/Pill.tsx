import type { ReactNode } from 'react'

export function Pill({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <span className={`glass-thin inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-medium tracking-wide text-white/90 ${className}`}>{children}</span>
}

export function FormatBadge({ label }: { label: string }) {
  return (
    <span className="inline-flex items-center rounded-[6px] border border-white/35 px-1.5 py-[1px] text-[10px] font-bold tracking-wider text-white/90">
      {label}
    </span>
  )
}
