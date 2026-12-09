"use client";

import { useEffect, useRef } from "react";
import { Bell, Search, X } from "lucide-react";
import { GENRES } from "@/lib/tracks";
import { useBrowse } from "@/components/providers";
import { Logo } from "./Logo";

export function TopBar() {
  const { query, setQuery, genre, setGenre } = useBrowse();
  const input = useRef<HTMLInputElement>(null);

  // "/" focuses the search box
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "/" && !(e.target as HTMLElement).closest("input, textarea")) {
        e.preventDefault();
        input.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <header className="sticky top-0 z-20 -mx-4 px-4 pb-3 pt-4 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8">
      {/* fade so content slides under the glass */}
      <div className="pointer-events-none absolute inset-0 -z-10 bg-obsidian/75 backdrop-blur-2xl [mask-image:linear-gradient(to_bottom,black_75%,transparent)]" />
      <div className="flex items-center gap-3">
        <div className="lg:hidden"><Logo compact /></div>

        <label className="glass group flex h-12 flex-1 items-center gap-3 rounded-2xl px-4 transition-all duration-300 focus-within:border-gold/40 focus-within:shadow-[0_0_0_4px_rgba(245,158,11,0.1),0_0_30px_-6px_rgba(245,158,11,0.5)] lg:max-w-2xl">
          <Search className="size-[18px] shrink-0 text-white/40 transition-colors group-focus-within:text-gold" />
          <input
            ref={input}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search beats, artists, BPM, key…"
            aria-label="Search tracks"
            className="min-w-0 flex-1 bg-transparent text-[15px] font-medium tracking-tight text-white outline-none placeholder:text-white/35"
          />
          {query ? (
            <button type="button" onClick={() => setQuery("")} aria-label="Clear search" className="rounded-full p-1 text-white/50 transition hover:bg-white/10 hover:text-white">
              <X className="size-4" />
            </button>
          ) : (
            <kbd className="hidden rounded-md border border-white/15 px-1.5 py-0.5 text-[11px] font-semibold text-white/35 sm:block">/</kbd>
          )}
        </label>

        <button type="button" aria-label="Notifications" className="glass relative hidden size-12 place-items-center rounded-2xl text-white/70 transition hover:scale-105 hover:text-white sm:grid">
          <Bell className="size-[18px]" />
          <span className="aura-gradient absolute right-3 top-3 size-2 rounded-full shadow-[0_0_8px_2px_rgba(239,68,68,0.8)]" />
        </button>
        <div className="aura-gradient grid size-12 shrink-0 place-items-center rounded-2xl text-sm font-extrabold text-black shadow-[0_0_24px_-4px_rgba(245,158,11,0.7)]" aria-label="Your profile">
          AT
        </div>
      </div>

      <div className="no-scrollbar -mx-4 mt-3 flex gap-2 overflow-x-auto px-4 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8" role="group" aria-label="Filter by genre">
        <Pill active={genre === null} onClick={() => setGenre(null)}>All</Pill>
        {GENRES.map((g) => (
          <Pill key={g} active={genre === g} onClick={() => setGenre(genre === g ? null : g)}>
            {g === "AI Experimental" && <span className="mr-1.5">✦</span>}
            {g}
          </Pill>
        ))}
      </div>
    </header>
  );
}

function Pill({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`shrink-0 whitespace-nowrap rounded-full px-4 py-2 text-[13px] font-semibold tracking-tight transition-all duration-300 active:scale-95 ${
        active
          ? "aura-gradient text-black shadow-[0_0_24px_-4px_rgba(239,68,68,0.8),inset_0_1px_0_rgb(255_255_255/0.4)]"
          : "glass text-white/70 hover:-translate-y-0.5 hover:bg-white/10 hover:text-white"
      }`}
    >
      {children}
    </button>
  );
}
