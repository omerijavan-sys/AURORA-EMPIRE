"use client";

import { useEffect, useRef, useState } from "react";
import { Flame } from "lucide-react";
import { formatKes } from "@/lib/format";
import type { Track } from "@/lib/tracks";

const AMOUNTS = [20, 50, 100, 250];

/** "Drop Aura" — tip the creator. UI only; M-Pesa/STK push lands with the payments step. */
export function DropAuraButton({ track, compact = false }: { track: Track; compact?: boolean }) {
  const [open, setOpen] = useState(false);
  const [sent, setSent] = useState<number | null>(null);
  const [burst, setBurst] = useState(0);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  useEffect(() => {
    if (sent === null) return;
    const t = setTimeout(() => setSent(null), 2400);
    return () => clearTimeout(t);
  }, [sent]);

  const drop = (amt: number) => {
    setSent(amt);
    setBurst((b) => b + 1);
    setOpen(false);
  };

  return (
    <div ref={root} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={`Drop Aura: tip ${track.artist}`}
        className={`group relative inline-flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-crimson/40 bg-crimson/10 font-bold text-crimson transition-all duration-300 hover:border-crimson/70 hover:bg-crimson/20 hover:shadow-[0_0_24px_-4px_rgba(239,68,68,0.8)] active:scale-95 ${
          compact ? "w-10 justify-center" : "px-3.5 text-[13px]"
        }`}
      >
        <Flame className="size-[17px] shrink-0 transition-transform duration-300 group-hover:-translate-y-0.5 group-hover:scale-110" />
        {!compact && <span className="tracking-tight">Drop Aura</span>}

        {/* particle burst */}
        {burst > 0 && (
          <span key={burst} className="pointer-events-none absolute inset-0 grid place-items-center" aria-hidden>
            {Array.from({ length: 12 }).map((_, i) => {
              const a = (i / 12) * Math.PI * 2;
              return (
                <span
                  key={i}
                  className="absolute size-1.5 rounded-full animate-burst"
                  style={
                    {
                      background: i % 2 ? "#f59e0b" : "#ef4444",
                      boxShadow: `0 0 8px 1px ${i % 2 ? "#f59e0b" : "#ef4444"}`,
                      "--bx": `${Math.cos(a) * 38}px`,
                      "--by": `${Math.sin(a) * 38 - 16}px`,
                    } as React.CSSProperties
                  }
                />
              );
            })}
          </span>
        )}
      </button>

      {open && (
        <div role="dialog" aria-label="Choose tip amount" className="glass-strong absolute bottom-[calc(100%+12px)] right-0 z-50 w-64 rounded-2xl p-4 animate-rise sm:left-1/2 sm:right-auto sm:-translate-x-1/2">
          <p className="text-sm font-bold tracking-tight">Drop Aura on {track.artist}</p>
          <p className="mt-0.5 text-xs text-white/50">100% goes to the creator.</p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            {AMOUNTS.map((a) => (
              <button
                key={a}
                type="button"
                onClick={() => drop(a)}
                className="rounded-xl border border-white/10 bg-white/5 py-2.5 text-sm font-bold tabular transition-all hover:border-gold/50 hover:bg-gold/10 hover:text-gold active:scale-95"
              >
                {formatKes(a)}
              </button>
            ))}
          </div>
        </div>
      )}

      {sent !== null && (
        <div role="status" className="glass-strong absolute bottom-[calc(100%+12px)] right-0 z-50 whitespace-nowrap rounded-xl px-3.5 py-2 text-xs font-semibold animate-rise sm:left-1/2 sm:right-auto sm:-translate-x-1/2">
          <span className="aura-text font-extrabold">+{formatKes(sent)}</span> Aura dropped 🔥
        </div>
      )}
    </div>
  );
}
