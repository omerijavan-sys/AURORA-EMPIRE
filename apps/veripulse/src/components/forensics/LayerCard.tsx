"use client";

import { ChevronDown, Loader2, type LucideIcon } from "lucide-react";
import { useState } from "react";

export function LayerCard({
  index,
  title,
  subtitle,
  icon: Icon,
  status,
  tone = "neutral",
  defaultOpen = false,
  children,
}: {
  index: number;
  title: string;
  subtitle: string;
  icon: LucideIcon;
  status: string;
  tone?: "ok" | "warn" | "bad" | "neutral" | "busy";
  defaultOpen?: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const pill = {
    ok: "border-emerald/40 bg-emerald/10 text-emerald",
    warn: "border-gold/40 bg-gold/10 text-gold",
    bad: "border-crimson/45 bg-crimson/10 text-crimson",
    neutral: "border-white/10 bg-white/5 text-white/60",
    busy: "border-cyan/30 bg-cyan/10 text-cyan",
  }[tone];

  return (
    <section className="glass-panel overflow-hidden rounded-3xl">
      <button onClick={() => setOpen((v) => !v)} aria-expanded={open} className="flex w-full items-center gap-4 p-4 text-left sm:p-5">
        <span className="grid size-11 shrink-0 place-items-center rounded-2xl border border-white/10 bg-white/5">
          <Icon className="size-5 text-white/75" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[10px] font-semibold uppercase tracking-[0.18em] text-white/40">Layer {index}</span>
          <span className="block truncate text-[15px] font-semibold">{title}</span>
          <span className="block truncate text-xs text-white/45">{subtitle}</span>
        </span>
        <span className={`hidden shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold sm:inline-flex ${pill}`}>
          {tone === "busy" && <Loader2 className="size-3 animate-spin" />}
          {status}
        </span>
        <ChevronDown className={`size-5 shrink-0 text-white/40 transition ${open ? "rotate-180" : ""}`} />
      </button>
      {open && <div className="border-t border-white/10 p-4 sm:p-5">{children}</div>}
    </section>
  );
}
