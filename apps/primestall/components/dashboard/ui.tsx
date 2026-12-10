"use client";

import { useEffect, useState } from "react";
import { parseMoney } from "@/lib/money";

export function Section({ title, hint, action, children }: { title: string; hint?: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="glass rounded-3xl p-5">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold">{title}</h2>
          {hint && <p className="mt-0.5 text-sm text-white/45">{hint}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

export function Field({ label, hint, children, className = "" }: { label: string; hint?: string; children: React.ReactNode; className?: string }) {
  return (
    <label className={`block ${className}`}>
      <span className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-white/45">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-white/35">{hint}</span>}
    </label>
  );
}

/** Money typed as "1,500" or "1500.50", stored as integer minor units. */
export function MoneyInput({ value, onChange, currency, placeholder, allowEmpty = false }: { value: number | null; onChange: (v: number | null) => void; currency: string; placeholder?: string; allowEmpty?: boolean }) {
  const show = (v: number | null) => (v == null ? "" : (v / 100).toFixed(v % 100 ? 2 : 0));
  const [text, setText] = useState(show(value));
  useEffect(() => {
    if (parseMoney(text) !== value && !(allowEmpty && text === "" && value == null)) setText(show(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  const bad = text !== "" && parseMoney(text) == null;
  return (
    <div className="relative">
      <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-white/40">{currency}</span>
      <input
        className={`field pl-12 tabular-nums ${bad ? "!border-crimson" : ""}`}
        inputMode="decimal"
        placeholder={placeholder ?? "0"}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          if (e.target.value === "" && allowEmpty) return onChange(null);
          const m = parseMoney(e.target.value || "0");
          if (m != null) onChange(m);
        }}
      />
    </div>
  );
}

export function PercentInput({ bps, onChange, max = 90 }: { bps: number; onChange: (bps: number) => void; max?: number }) {
  return (
    <div className="relative">
      <input
        className="field pr-9 tabular-nums"
        type="number"
        min={0}
        max={max}
        step={1}
        value={Math.round(bps / 100)}
        onChange={(e) => onChange(Math.min(max, Math.max(0, Math.round(Number(e.target.value) || 0))) * 100)}
      />
      <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-sm text-white/40">%</span>
    </div>
  );
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)} className={`relative h-7 w-12 shrink-0 rounded-full transition ${checked ? "bg-emerald" : "bg-white/15"}`}>
      <span className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all ${checked ? "left-[22px]" : "left-0.5"}`} />
    </button>
  );
}

export function Stat({ label, value, sub, tone = "text-white" }: { label: string; value: string; sub?: string; tone?: string }) {
  return (
    <div className="glass rounded-3xl p-4">
      <p className="text-xs font-medium uppercase tracking-wide text-white/45">{label}</p>
      <p className={`mt-1.5 text-2xl font-bold tabular-nums tracking-tight ${tone}`}>{value}</p>
      {sub && <p className="mt-0.5 text-xs text-white/40">{sub}</p>}
    </div>
  );
}

export async function copy(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
