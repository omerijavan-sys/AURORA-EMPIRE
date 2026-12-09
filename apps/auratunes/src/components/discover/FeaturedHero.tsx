"use client";

import { BadgeCheck, Check, Lock, Pause, Play } from "lucide-react";
import { formatKes, formatPlays, formatTime } from "@/lib/format";
import type { Track } from "@/lib/tracks";
import { usePlayer, usePosition } from "@/components/providers";
import { CoverArt } from "@/components/ui/CoverArt";
import { Equalizer } from "@/components/ui/Equalizer";
import { Waveform } from "@/components/ui/Waveform";

export function FeaturedHero({ track }: { track: Track }) {
  const { current, playing, playTrack, toggle, unlocked, unlock } = usePlayer();
  const pos = usePosition();
  const isCurrent = current?.id === track.id;
  const isPlaying = isCurrent && playing;
  const progress = isCurrent ? pos / track.duration : 0;
  const owned = unlocked.has(track.id);
  const [c1, c2] = track.palette;

  return (
    <section aria-label="Featured drop" className="glass relative isolate overflow-hidden rounded-[32px] p-5 animate-fade-up sm:p-8">
      {/* palette-tinted atmosphere */}
      <div className="absolute -left-24 -top-24 -z-10 size-96 rounded-full opacity-40 blur-[90px]" style={{ background: c1 }} />
      <div className="absolute -bottom-32 right-0 -z-10 size-96 rounded-full opacity-30 blur-[100px]" style={{ background: c2 }} />

      <div className="flex flex-col gap-6 md:flex-row md:items-center md:gap-9">
        {/* cover */}
        <div className="group relative mx-auto w-full max-w-[220px] shrink-0 sm:max-w-[260px] md:mx-0 md:w-[260px]">
          <div className="absolute -inset-3 rounded-[34px] opacity-60 blur-2xl transition-opacity duration-500 group-hover:opacity-90" style={{ background: `linear-gradient(135deg, ${c1}, ${c2})` }} />
          <CoverArt track={track} className="relative aspect-square w-full rounded-[28px] shadow-2xl ring-1 ring-white/20 transition-transform duration-500 group-hover:scale-[1.03] group-hover:-rotate-1" />
          <button
            type="button"
            onClick={() => toggle(track)}
            aria-label={isPlaying ? `Pause ${track.title}` : `Play ${track.title}`}
            className="glass-strong absolute bottom-3 right-3 grid size-14 place-items-center rounded-full text-white transition-transform duration-300 hover:scale-110 active:scale-95"
          >
            {isPlaying ? <Pause className="size-6 fill-current" /> : <Play className="ml-0.5 size-6 fill-current" />}
          </button>
        </div>

        {/* info */}
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 text-[11px] font-extrabold uppercase tracking-[0.18em] text-gold">
            <span className="relative flex size-2">
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-gold opacity-75" />
              <span className="relative inline-flex size-2 rounded-full bg-gold" />
            </span>
            Featured Drop
            {isPlaying && <Equalizer className="ml-1" />}
          </div>

          <h1 className="mt-3 text-[clamp(2rem,5vw,3.6rem)] font-extrabold leading-[0.95] tracking-[-0.04em]">{track.title}</h1>

          <div className="mt-4 flex flex-wrap items-center gap-2.5">
            <span className="glass inline-flex items-center gap-2 rounded-full py-1 pl-1 pr-3 text-sm font-semibold">
              <span className="aura-gradient grid size-6 place-items-center rounded-full text-[11px] font-extrabold text-black">{track.artist[0]}</span>
              {track.artist}
              {track.verified && <BadgeCheck className="size-4 fill-gold text-black" aria-label="Verified artist" />}
            </span>
            <Tag>{track.genre}</Tag>
            <Tag mono>{track.bpm} BPM</Tag>
            <Tag mono>Key · {track.key}</Tag>
            <Tag mono>{formatPlays(track.plays)} plays</Tag>
          </div>

          <p className="mt-4 max-w-xl text-[15px] leading-relaxed text-white/60">{track.blurb}</p>

          {/* waveform preview */}
          <div className="mt-6">
            <Waveform
              seed={track.seed}
              progress={progress}
              label={`${track.title} waveform preview`}
              className="h-16 sm:h-20"
              onSeek={(f) => playTrack(track, f * track.duration)}
            />
            <div className="mt-2 flex justify-between text-xs font-medium text-white/45 tabular">
              <span>{formatTime(isCurrent ? pos : 0)}</span>
              <span className="text-white/30">Tap the waveform to preview</span>
              <span>{formatTime(track.duration)}</span>
            </div>
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => unlock(track.id)}
              disabled={owned}
              className="btn-gold inline-flex h-14 items-center gap-2.5 rounded-2xl px-7 text-[15px] tracking-tight disabled:cursor-default disabled:hover:scale-100"
            >
              {owned ? <Check className="size-5" strokeWidth={3} /> : <Lock className="size-[18px]" strokeWidth={2.6} />}
              <span className="tabular">{owned ? "Unlocked — Ready to download" : `Unlock Full Track (${formatKes(track.priceKes)})`}</span>
            </button>
            <button
              type="button"
              onClick={() => toggle(track)}
              className="glass inline-flex h-14 items-center gap-2 rounded-2xl px-6 text-[15px] font-semibold transition-all duration-300 hover:-translate-y-0.5 hover:bg-white/10 active:scale-95"
            >
              {isPlaying ? <Pause className="size-[18px] fill-current" /> : <Play className="size-[18px] fill-current" />}
              {isPlaying ? "Pause" : "Play preview"}
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}

function Tag({ children, mono }: { children: React.ReactNode; mono?: boolean }) {
  return (
    <span className={`rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-semibold text-white/75 ${mono ? "tabular" : ""}`}>{children}</span>
  );
}
