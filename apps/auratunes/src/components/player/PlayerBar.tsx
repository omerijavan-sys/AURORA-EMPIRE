"use client";

import { useState } from "react";
import { BadgeCheck, Pause, Play, SkipBack, SkipForward, Volume1, Volume2, VolumeX } from "lucide-react";
import { formatTime } from "@/lib/format";
import { usePlayer, usePosition } from "@/components/providers";
import { CoverArt } from "@/components/ui/CoverArt";
import { Slider } from "@/components/ui/Slider";
import { DropAuraButton } from "./DropAuraButton";
import { UnlockButton } from "./UnlockButton";

export function PlayerBar() {
  const { current } = usePlayer();
  if (!current) return null;
  return <PlayerBarInner key="player" />;
}

function PlayerBarInner() {
  const { current, playing, toggle, next, prev, seek, volume, setVolume } = usePlayer();
  const track = current!;
  const pos = usePosition();
  const [scrub, setScrub] = useState<number | null>(null);
  const [lastVol, setLastVol] = useState(0.8);
  const shownPos = scrub ?? pos;

  const VolIcon = volume === 0 ? VolumeX : volume < 0.5 ? Volume1 : Volume2;

  const progress = (
    <div className="flex w-full items-center gap-3 text-[11px] font-semibold text-white/45 tabular">
      <span className="w-9 text-right">{formatTime(shownPos)}</span>
      <Slider
        label="Seek"
        value={shownPos / track.duration}
        valueText={`${formatTime(shownPos)} of ${formatTime(track.duration)}`}
        onChange={(v) => setScrub(v * track.duration)}
        onCommit={(v) => {
          seek(v * track.duration);
          setScrub(null);
        }}
      />
      <span className="w-9">{formatTime(track.duration)}</span>
    </div>
  );

  return (
    <div
      role="region"
      aria-label="Audio player"
      className="glass-strong fixed inset-x-3 bottom-[calc(max(0.75rem,env(safe-area-inset-bottom))+4.6rem)] z-40 rounded-[26px] p-3 animate-rise lg:inset-x-auto lg:bottom-4 lg:left-[18.5rem] lg:right-4 lg:p-3.5"
    >
      {/* ambient tint from the cover */}
      <div className="pointer-events-none absolute inset-0 -z-10 overflow-hidden rounded-[26px]">
        <div className="absolute -left-10 top-1/2 size-48 -translate-y-1/2 rounded-full opacity-35 blur-3xl transition-colors duration-700" style={{ background: track.palette[0] }} />
      </div>

      <div className="flex items-center gap-3 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)_minmax(0,1fr)] lg:gap-6">
        {/* now playing */}
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <div className="relative shrink-0">
            <div
              className={`absolute -inset-1 rounded-full blur-md transition-opacity duration-500 ${playing ? "opacity-90 animate-glow" : "opacity-30"}`}
              style={{ background: `conic-gradient(from 0deg, #ef4444, #f59e0b, ${track.palette[0]}, #ef4444)` }}
            />
            <div className="relative size-12 animate-spin-slow overflow-hidden rounded-full ring-1 ring-white/25 lg:size-14" style={{ animationPlayState: playing ? "running" : "paused" }}>
              <CoverArt track={track} className="size-full" />
              <span className="absolute inset-0 m-auto size-2.5 rounded-full bg-obsidian ring-1 ring-white/30" />
            </div>
          </div>
          <div className="min-w-0">
            <p key={track.id} className="truncate text-[15px] font-bold tracking-tight animate-fade-up">{track.title}</p>
            <p className="flex items-center gap-1 truncate text-xs font-medium text-white/55">
              {track.artist}
              {track.verified && <BadgeCheck className="size-3.5 shrink-0 fill-gold text-black" aria-label="Verified" />}
              <span className="hidden text-white/30 sm:inline">· {track.bpm} BPM · {track.key}</span>
            </p>
          </div>
        </div>

        {/* transport + progress (desktop) */}
        <div className="hidden flex-col items-center gap-1 lg:flex">
          <Transport playing={playing} onToggle={() => toggle()} onPrev={prev} onNext={next} />
          {progress}
        </div>

        {/* actions */}
        <div className="flex shrink-0 items-center justify-end gap-2">
          <div className="hidden items-center gap-2 xl:flex">
            <button
              type="button"
              aria-label={volume === 0 ? "Unmute" : "Mute"}
              onClick={() => {
                if (volume === 0) setVolume(lastVol || 0.8);
                else {
                  setLastVol(volume);
                  setVolume(0);
                }
              }}
              className="rounded-lg p-1.5 text-white/60 transition hover:text-white"
            >
              <VolIcon className="size-[18px]" />
            </button>
            <div className="w-24">
              <Slider label="Volume" size="sm" value={volume} onChange={setVolume} valueText={`${Math.round(volume * 100)}%`} />
            </div>
          </div>
          <span className="hidden sm:block"><DropAuraButton track={track} /></span>
          <span className="sm:hidden"><DropAuraButton track={track} compact /></span>
          <span className="hidden sm:block"><UnlockButton track={track} /></span>
          <span className="sm:hidden"><UnlockButton track={track} compact /></span>
          <button
            type="button"
            onClick={() => toggle()}
            aria-label={playing ? "Pause" : "Play"}
            className="grid size-10 place-items-center rounded-full bg-white text-black transition-transform active:scale-90 lg:hidden"
          >
            {playing ? <Pause className="size-5 fill-current" /> : <Play className="ml-0.5 size-5 fill-current" />}
          </button>
        </div>
      </div>

      {/* mobile / tablet: transport + progress row */}
      <div className="mt-1.5 flex items-center gap-2 lg:hidden">
        <button type="button" onClick={prev} aria-label="Previous track" className="hidden rounded-full p-1.5 text-white/70 hover:text-white sm:block">
          <SkipBack className="size-4 fill-current" />
        </button>
        {progress}
        <button type="button" onClick={next} aria-label="Next track" className="rounded-full p-1.5 text-white/70 hover:text-white">
          <SkipForward className="size-4 fill-current" />
        </button>
      </div>
    </div>
  );
}

function Transport({ playing, onToggle, onPrev, onNext }: { playing: boolean; onToggle: () => void; onPrev: () => void; onNext: () => void }) {
  return (
    <div className="flex items-center gap-5">
      <button type="button" onClick={onPrev} aria-label="Previous track" className="text-white/60 transition hover:scale-110 hover:text-white active:scale-90">
        <SkipBack className="size-5 fill-current" />
      </button>
      <button
        type="button"
        onClick={onToggle}
        aria-label={playing ? "Pause" : "Play"}
        className="grid size-11 place-items-center rounded-full bg-white text-black shadow-[0_0_24px_-2px_rgba(255,255,255,0.4)] transition-transform duration-300 hover:scale-110 active:scale-90"
      >
        {playing ? <Pause className="size-5 fill-current" /> : <Play className="ml-0.5 size-5 fill-current" />}
      </button>
      <button type="button" onClick={onNext} aria-label="Next track" className="text-white/60 transition hover:scale-110 hover:text-white active:scale-90">
        <SkipForward className="size-5 fill-current" />
      </button>
    </div>
  );
}
