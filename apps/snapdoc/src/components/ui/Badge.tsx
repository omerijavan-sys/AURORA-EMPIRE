import type { LucideIcon } from "lucide-react";

export type Tone = "live" | "ai" | "done" | "gold" | "neutral";

const tones: Record<Tone, string> = {
  live: "border-crimson/45 bg-crimson/10 text-crimson",
  ai: "border-cyan/40 bg-cyan/10 text-cyan",
  done: "border-emerald/40 bg-emerald/10 text-emerald",
  gold: "border-gold/40 bg-gold/10 text-gold",
  neutral: "border-white/10 bg-white/5 text-white/65",
};

export function Badge({ tone = "neutral", icon: Icon, children, className = "" }: { tone?: Tone; icon?: LucideIcon; children: React.ReactNode; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider ${tones[tone]} ${className}`}>
      {Icon && <Icon className="size-3.5" strokeWidth={2.4} />}
      {children}
    </span>
  );
}
