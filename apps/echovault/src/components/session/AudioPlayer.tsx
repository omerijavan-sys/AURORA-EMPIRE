"use client";

import { Pause, Play, RotateCcw, RotateCw } from "lucide-react";
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import { formatClock } from "@/lib/transcript";

export interface PlayerHandle {
  seek(sec: number, play?: boolean): void;
}

const RATES = [1, 1.25, 1.5, 2, 0.75];

/** Minimal glass audio player. Reports the current time so the transcript can follow along. */
export const AudioPlayer = forwardRef<PlayerHandle, { src: string; fallbackDuration: number; onTime: (t: number) => void }>(function AudioPlayer(
  { src, fallbackDuration, onTime },
  ref,
) {
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(fallbackDuration);
  const [rate, setRate] = useState(1);

  useImperativeHandle(ref, () => ({
    seek(sec, play = true) {
      const a = audio.current;
      if (!a) return;
      a.currentTime = Math.max(0, sec);
      setTime(a.currentTime);
      onTime(a.currentTime);
      if (play) void a.play().catch(() => {});
    },
  }));

  useEffect(() => {
    const a = audio.current;
    if (!a) return;
    let raf = 0;
    const tick = () => {
      setTime(a.currentTime);
      onTime(a.currentTime);
      if (!a.paused) raf = requestAnimationFrame(tick);
    };
    const onPlay = () => {
      setPlaying(true);
      raf = requestAnimationFrame(tick);
    };
    const onPause = () => {
      setPlaying(false);
      cancelAnimationFrame(raf);
      tick();
    };
    const onMeta = () => {
      if (Number.isFinite(a.duration) && a.duration > 0) setDuration(a.duration);
    };
    a.addEventListener("play", onPlay);
    a.addEventListener("pause", onPause);
    a.addEventListener("ended", onPause);
    a.addEventListener("loadedmetadata", onMeta);
    a.addEventListener("durationchange", onMeta);
    return () => {
      cancelAnimationFrame(raf);
      a.removeEventListener("play", onPlay);
      a.removeEventListener("pause", onPause);
      a.removeEventListener("ended", onPause);
      a.removeEventListener("loadedmetadata", onMeta);
      a.removeEventListener("durationchange", onMeta);
    };
  }, [onTime]);

  const pct = duration ? Math.min(100, (time / duration) * 100) : 0;
  const skip = (d: number) => {
    const a = audio.current;
    if (a) a.currentTime = Math.max(0, Math.min(duration || a.duration || 0, a.currentTime + d));
  };

  return (
    <div className="glass flex items-center gap-3 rounded-full p-2 pr-4">
      <audio ref={audio} src={src} preload="metadata" />
      <button
        type="button"
        onClick={() => (audio.current?.paused ? void audio.current.play() : audio.current?.pause())}
        className="grid size-11 shrink-0 place-items-center rounded-full bg-white text-black transition active:scale-95"
        aria-label={playing ? "Pause" : "Play"}
      >
        {playing ? <Pause className="size-5 fill-current" /> : <Play className="size-5 translate-x-px fill-current" />}
      </button>
      <button type="button" onClick={() => skip(-10)} className="hidden text-white/55 hover:text-white sm:block" aria-label="Back 10 seconds">
        <RotateCcw className="size-4" />
      </button>
      <span className="w-12 shrink-0 text-right font-mono text-xs tabular-nums text-white/70">{formatClock(time)}</span>
      <input
        type="range"
        min={0}
        max={duration || 0}
        step={0.1}
        value={Math.min(time, duration || 0)}
        onChange={(e) => {
          const a = audio.current;
          if (a) a.currentTime = Number(e.target.value);
          setTime(Number(e.target.value));
        }}
        className="h-1.5 min-w-0 flex-1 cursor-pointer appearance-none rounded-full accent-cyan"
        style={{ background: `linear-gradient(90deg, #06b6d4 ${pct}%, rgb(255 255 255 / 0.12) ${pct}%)` }}
        aria-label="Seek"
      />
      <span className="w-12 shrink-0 font-mono text-xs tabular-nums text-white/40">{formatClock(duration)}</span>
      <button type="button" onClick={() => skip(10)} className="hidden text-white/55 hover:text-white sm:block" aria-label="Forward 10 seconds">
        <RotateCw className="size-4" />
      </button>
      <button
        type="button"
        onClick={() => {
          const next = RATES[(RATES.indexOf(rate) + 1) % RATES.length];
          setRate(next);
          if (audio.current) audio.current.playbackRate = next;
        }}
        className="w-11 shrink-0 rounded-full border border-white/10 px-1.5 py-1 text-[11px] font-semibold tabular-nums text-white/70 hover:text-white"
        aria-label="Playback speed"
      >
        {rate}×
      </button>
    </div>
  );
});
