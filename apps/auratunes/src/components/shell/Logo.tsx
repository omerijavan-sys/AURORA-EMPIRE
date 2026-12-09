export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <span className="relative grid size-9 place-items-center rounded-xl aura-gradient shadow-[0_0_24px_-2px_rgba(239,68,68,0.7)]">
        <span className="flex h-4 items-center gap-[2.5px]" aria-hidden>
          {[0.5, 1, 0.65, 0.9, 0.4].map((h, i) => (
            <span key={i} className="w-[2.5px] rounded-full bg-black/80" style={{ height: `${h * 100}%` }} />
          ))}
        </span>
      </span>
      {!compact && (
        <span className="text-[19px] font-extrabold tracking-tight">
          Aura<span className="aura-text">Tunes</span>
        </span>
      )}
    </div>
  );
}
