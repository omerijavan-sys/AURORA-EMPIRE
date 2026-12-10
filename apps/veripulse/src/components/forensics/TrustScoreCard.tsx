"use client";

import { BadgeCheck, Loader2, Save, ShieldAlert, ShieldCheck, TriangleAlert, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/Button";
import type { TrustScore, TrustVerdict } from "@/lib/forensics/score";

const VERDICTS: Record<TrustVerdict, { label: string; icon: LucideIcon; color: string; ring: string; glow: string; text: string }> = {
  "crypto-verified": { label: "CRYPTOGRAPHICALLY VERIFIED", icon: BadgeCheck, color: "#10b981", ring: "url(#vp-gold-emerald)", glow: "glow-gold", text: "text-gold" },
  "likely-organic": { label: "LIKELY ORGANIC / UNALTERED", icon: ShieldCheck, color: "#06b6d4", ring: "#06b6d4", glow: "glow-verified", text: "text-cyan" },
  suspicious: { label: "SUSPICIOUS EDITS DETECTED", icon: TriangleAlert, color: "#f59e0b", ring: "#f59e0b", glow: "glow-gold", text: "text-gold" },
  "high-risk": { label: "HIGH AI / MANIPULATION RISK", icon: ShieldAlert, color: "#ef4444", ring: "#ef4444", glow: "glow-tampered", text: "text-crimson" },
};

function Ring({ score, stroke }: { score: number; stroke: string }) {
  const r = 52;
  const c = 2 * Math.PI * r;
  return (
    <svg viewBox="0 0 128 128" className="size-36 -rotate-90 sm:size-40" aria-hidden>
      <defs>
        <linearGradient id="vp-gold-emerald" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#f59e0b" />
          <stop offset="1" stopColor="#10b981" />
        </linearGradient>
      </defs>
      <circle cx="64" cy="64" r={r} fill="none" stroke="rgb(255 255 255 / 0.08)" strokeWidth="10" />
      <circle
        cx="64"
        cy="64"
        r={r}
        fill="none"
        stroke={stroke}
        strokeWidth="10"
        strokeLinecap="round"
        strokeDasharray={c}
        strokeDashoffset={c * (1 - score / 100)}
        style={{ transition: "stroke-dashoffset 0.9s cubic-bezier(0.22,1,0.36,1)" }}
      />
    </svg>
  );
}

export function TrustScoreCard({
  trust,
  running,
  onSave,
  saved,
}: {
  trust: TrustScore;
  running: string[];
  onSave: () => void;
  saved: string | null;
}) {
  const v = VERDICTS[trust.verdict];
  const Icon = v.icon;
  return (
    <article className={`glass-panel animate-rise overflow-hidden rounded-3xl ${v.glow}`}>
      <div className="flex flex-col items-center gap-5 p-6 sm:flex-row sm:items-center">
        <div className="relative grid place-items-center">
          <Ring score={trust.score} stroke={v.ring} />
          <div className="absolute text-center">
            <p className="font-mono text-4xl font-semibold tabular-nums tracking-tight">{trust.score}%</p>
            <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-white/40">Trust score</p>
          </div>
        </div>
        <div className="min-w-0 flex-1 text-center sm:text-left">
          <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-white/40">Authenticity verdict</p>
          <h2 className={`mt-1 flex items-center justify-center gap-2 text-lg font-bold tracking-tight sm:justify-start sm:text-xl ${v.text}`}>
            <Icon className="size-6 shrink-0" /> {v.label}
          </h2>
          {running.length > 0 ? (
            <p className="mt-2 flex items-center justify-center gap-2 text-xs text-white/50 sm:justify-start">
              <Loader2 className="size-3.5 animate-spin text-cyan" /> Still running: {running.join(", ")}
            </p>
          ) : (
            trust.missing.length > 0 && <p className="mt-2 text-xs text-white/45">Not included: {trust.missing.join(", ")}</p>
          )}
          <div className="mt-4 flex flex-wrap justify-center gap-2 sm:justify-start">
            <Button variant={saved ? "glass" : "primary"} onClick={onSave} disabled={running.length > 0 && !saved}>
              <Save className="size-4" /> {saved ? `Saved as ${saved}` : "Save Forensic Report to Vault"}
            </Button>
          </div>
        </div>
      </div>

      <div className="border-t border-white/10 px-6 py-4">
        <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-white/40">How the score was reached</p>
        <ul className="mt-2 space-y-1.5">
          {trust.factors.length === 0 && <li className="text-xs text-white/45">Waiting for the first signals…</li>}
          {trust.factors.map((f, i) => (
            <li key={i} className="flex items-start gap-3 text-[13px]">
              <span className={`w-10 shrink-0 text-right font-mono tabular-nums ${f.points >= 0 ? "text-emerald" : "text-crimson"}`}>
                {f.points > 0 ? "+" : ""}
                {f.points}
              </span>
              <span className="w-20 shrink-0 text-white/40">{f.layer}</span>
              <span className="min-w-0 flex-1 text-white/75">{f.label}</span>
            </li>
          ))}
        </ul>
        <p className="mt-4 text-[11px] leading-relaxed text-white/40">
          Only a valid VeriPulse receipt is proof. Without one, this score is a weighted estimate: metadata can be stripped or faked,
          ELA can flag innocent edges and text, and the AI model can be wrong in both directions. Use it to decide what to look at
          closer, not as a final ruling.
        </p>
      </div>
    </article>
  );
}
