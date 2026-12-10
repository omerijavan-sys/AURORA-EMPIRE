import type { LucideIcon } from "lucide-react";

export type Tone = "verified" | "tampered" | "hardware" | "neutral";

const tones: Record<Tone, string> = {
  verified: "border-emerald/40 bg-emerald/10 text-emerald",
  tampered: "border-crimson/45 bg-crimson/10 text-crimson",
  hardware: "border-gold/40 bg-gold/10 text-gold",
  neutral: "border-white/10 bg-white/5 text-white/65",
};

export function Badge({ tone = "neutral", icon: Icon, children }: { tone?: Tone; icon?: LucideIcon; children: React.ReactNode }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider ${tones[tone]}`}>
      {Icon && <Icon className="size-3.5" strokeWidth={2.4} />}
      {children}
    </span>
  );
}
