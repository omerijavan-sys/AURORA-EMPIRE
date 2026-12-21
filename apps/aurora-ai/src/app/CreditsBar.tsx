import { Zap } from "lucide-react";
import { useCredits, type MyCredits } from "./credits";

const n = (v: number) => Math.max(0, Math.floor(v)).toLocaleString("en-KE");

/** Your credits, always in sight: a small pill that opens the pricing page. */
export function CreditsBadge({ onClick, compact = false }: { onClick: () => void; compact?: boolean }) {
  const mine = useCredits();
  if (!mine) return null;
  const low = !mine.admin && mine.available < 10;
  return (
    <button onClick={onClick} aria-label={mine.admin ? "Admin: every model, no credits used" : `${n(mine.available)} credits left. See plans and top up`}
      className={`flex shrink-0 items-center gap-1 rounded-full border ${low ? "border-amber-300/50 bg-amber-300/15 text-amber-100" : "border-white/15 bg-white/10 text-white"} ${compact ? "px-2 py-1 text-[10px]" : "px-2.5 py-1 text-[11px]"} font-semibold backdrop-blur`}>
      <Zap className={`${compact ? "h-3 w-3" : "h-3.5 w-3.5"} ${low ? "text-amber-300" : "text-cyan-300"}`} aria-hidden />
      {mine.admin ? "Admin" : n(mine.available)}
    </button>
  );
}

/** What's left of this period's plan credits (Free: today's 50), with top-up credits beside it. */
export function UsageBar({ mine, className = "" }: { mine: MyCredits; className?: string }) {
  if (mine.admin) return <p className={`text-[11px] text-white/60 ${className}`}>Primegram admin: every model, no credits used.</p>;
  const total = Math.max(mine.period_credits, 1), left = Math.min(mine.plan_left, total), pct = Math.round((left / total) * 100);
  const period = mine.plan === "free" ? "today" : "this month";
  return (
    <div className={className}>
      <div className="flex items-baseline justify-between text-[11px] text-white/70">
        <span><b className="text-white">{n(left)}</b> of {n(mine.period_credits)} plan credits left {period}</span>
        {mine.topup_credits > 0 && <span className="text-emerald-200">+{n(mine.topup_credits)} top-up</span>}
      </div>
      <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-white/10" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={left} aria-label="Plan credits left">
        <div className={`h-full rounded-full ${pct < 10 ? "bg-amber-300" : "bg-gradient-to-r from-cyan-300 to-fuchsia-400"}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}
