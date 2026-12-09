"use client";

import type { CSSProperties } from "react";
import { Clock, Heart, Headphones, Pause, Play, Sparkles } from "lucide-react";
import { formatKes, formatPlays, formatTime } from "@/lib/format";
import type { Track } from "@/lib/tracks";
import { usePlayer } from "@/components/providers";
import { useData } from "@/components/data";
import { CoverArt } from "@/components/ui/CoverArt";
import { Equalizer } from "@/components/ui/Equalizer";

export function TrackCard({ track, index, rank }: { track: Track; index: number; rank?: number }) {
  const { current, playing, toggle } = usePlayer();
  const { saved, toggleSaved } = useData();
  const isCurrent = current?.id === track.id;
  const isPlaying = isCurrent && playing;
  const isSaved = saved.has(track.id);

  return (
    <article
      onClick={() => toggle(track)}
      style={{ animationDelay: `${index * 70}ms`, "--glow": `${track.palette[0]}99` } as CSSProperties}
      className={`glass group relative cursor-pointer rounded-[26px] p-3 transition-all duration-500 animate-fade-up hover:-translate-y-1.5 hover:bg-white/[0.07] hover:shadow-[0_24px_60px_-20px_var(--glow)] ${
        isCurrent ? "border-gold/40 shadow-[0_0_0_1px_rgba(245,158,11,0.25),0_20px_60px_-24px_rgba(245,158,11,0.6)]" : ""
      }`}
    >
      <div className="relative">
        <CoverArt track={track} className="aspect-square w-full rounded-[20px] ring-1 ring-white/15 transition-transform duration-700 group-hover:scale-[1.02]" />

        {rank && <span className="glass-strong absolute left-2.5 top-2.5 grid size-8 place-items-center rounded-full text-xs font-extrabold tabular">{rank}</span>}
        {track.isAi && (
          <span className="glass-strong absolute left-2.5 top-2.5 inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wider text-gold" style={rank ? { left: "3.5rem" } : undefined}>
            <Sparkles className="size-3" /> AI
          </span>
        )}

        <button
          type="button"
          aria-label={isPlaying ? `Pause ${track.title}` : `Play ${track.title}`}
          className={`absolute inset-0 m-auto grid size-14 place-items-center rounded-full bg-white text-black shadow-[0_8px_30px_rgba(0,0,0,0.5)] transition-all duration-300 hover:scale-110 active:scale-95 ${
            isCurrent ? "scale-100 opacity-100" : "scale-75 opacity-0 group-hover:scale-100 group-hover:opacity-100 group-focus-within:scale-100 group-focus-within:opacity-100"
          }`}
        >
          {isPlaying ? <Pause className="size-6 fill-current" /> : <Play className="ml-0.5 size-6 fill-current" />}
        </button>

        <button
          type="button"
          aria-label={isSaved ? "Remove from library" : "Save to library"}
          aria-pressed={isSaved}
          onClick={(e) => {
            e.stopPropagation();
            toggleSaved(track.id);
          }}
          className="glass-strong absolute right-2.5 top-2.5 grid size-9 place-items-center rounded-full transition-transform hover:scale-110 active:scale-90"
        >
          <Heart className={`size-4 transition-colors ${isSaved ? "fill-crimson text-crimson drop-shadow-[0_0_8px_rgba(239,68,68,0.9)]" : "text-white/80"}`} />
        </button>

        {isPlaying && (
          <span className="glass-strong absolute bottom-2.5 left-2.5 rounded-full px-2.5 py-1.5">
            <Equalizer />
          </span>
        )}
      </div>

      <div className="px-1.5 pb-1 pt-3.5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="truncate text-[17px] font-bold leading-tight tracking-[-0.02em]">{track.title}</h3>
            <p className="mt-0.5 truncate text-sm font-medium text-white/55">{track.artist}</p>
          </div>
          <span className="aura-gradient shrink-0 rounded-full px-2.5 py-1 text-[11px] font-extrabold text-black tabular">{formatKes(track.priceKes)}</span>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs font-medium text-white/50 tabular">
          <span className="rounded-md bg-white/[0.07] px-2 py-0.5 font-semibold text-white/75">{track.genre}</span>
          <span>{track.bpm} BPM</span>
          <span className="inline-flex items-center gap-1"><Clock className="size-3" />{formatTime(track.duration)}</span>
          <span className="inline-flex items-center gap-1"><Headphones className="size-3" />{formatPlays(track.plays)}</span>
        </div>
      </div>
    </article>
  );
}
