export function Equalizer({ active = true, className = "" }: { active?: boolean; className?: string }) {
  return (
    <span className={`inline-flex h-4 items-end gap-[3px] ${className}`} aria-hidden>
      {[0, 0.25, 0.1, 0.4].map((d, i) => (
        <span
          key={i}
          className="aura-gradient h-full w-[3px] origin-bottom rounded-full animate-eq"
          style={{ animationDelay: `${d}s`, animationPlayState: active ? "running" : "paused", transform: "scaleY(0.3)" }}
        />
      ))}
    </span>
  );
}
