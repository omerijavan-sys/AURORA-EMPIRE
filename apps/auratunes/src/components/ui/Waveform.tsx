"use client";

import { memo, useMemo, useRef, useState, type PointerEvent } from "react";
import { auraColor, generatePeaks } from "@/lib/waveform";

interface Props {
  seed: number;
  /** 0..1 playback progress */
  progress: number;
  /** click / drag to seek or preview from a fraction */
  onSeek?: (fraction: number) => void;
  bars?: number;
  className?: string;
  label: string;
}

const Bars = memo(function Bars({ peaks, colored }: { peaks: number[]; colored: boolean }) {
  return (
    <div className="flex h-full w-full items-center gap-[2px] sm:gap-[3px]">
      {peaks.map((p, i) => (
        <span
          key={i}
          className="flex-1 rounded-full"
          style={{
            height: `${p * 100}%`,
            background: colored ? auraColor(i / (peaks.length - 1)) : "rgb(255 255 255 / 0.18)",
          }}
        />
      ))}
    </div>
  );
});

/** Interactive waveform: hover to preview a position, click to play from there. */
export function Waveform({ seed, progress, onSeek, bars = 84, className = "", label }: Props) {
  const peaks = useMemo(() => generatePeaks(seed, bars), [seed, bars]);
  const ref = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<number | null>(null);

  const frac = (e: PointerEvent) => {
    const r = ref.current!.getBoundingClientRect();
    return Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
  };

  return (
    <div
      ref={ref}
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(progress * 100)}
      onPointerMove={(e) => setHover(frac(e))}
      onPointerLeave={() => setHover(null)}
      onPointerDown={(e) => onSeek?.(frac(e))}
      onKeyDown={(e) => {
        if (e.key === "ArrowRight") onSeek?.(Math.min(1, progress + 0.05));
        if (e.key === "ArrowLeft") onSeek?.(Math.max(0, progress - 0.05));
        if (e.key === "Enter") onSeek?.(progress);
      }}
      className={`relative cursor-pointer touch-none select-none outline-none focus-visible:ring-2 focus-visible:ring-gold/60 rounded-lg ${className}`}
    >
      {/* base */}
      <Bars peaks={peaks} colored={false} />

      {/* hover preview */}
      {hover !== null && (
        <div className="absolute inset-0 transition-[clip-path] duration-75" style={{ clipPath: `inset(0 ${(1 - hover) * 100}% 0 0)`, opacity: 0.35 }}>
          <Bars peaks={peaks} colored />
        </div>
      )}

      {/* played (glowing) */}
      <div
        className="absolute inset-0 drop-shadow-[0_0_8px_rgba(239,68,68,0.55)]"
        style={{ clipPath: `inset(-24px ${(1 - progress) * 100}% -24px 0)` }}
      >
        <Bars peaks={peaks} colored />
      </div>

      {/* playhead */}
      {progress > 0 && (
        <div className="absolute inset-y-[-4px] w-px bg-white/80 shadow-[0_0_10px_2px_rgba(245,158,11,0.9)]" style={{ left: `${progress * 100}%` }} />
      )}
      {hover !== null && <div className="absolute inset-y-0 w-px bg-white/40" style={{ left: `${hover * 100}%` }} />}
    </div>
  );
}
