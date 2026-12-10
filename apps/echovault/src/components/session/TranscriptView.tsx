"use client";

import { Loader2 } from "lucide-react";
import { memo, useEffect, useRef, useState } from "react";
import { formatClock, segmentAt, type Segment } from "@/lib/transcript";

/** Timestamped transcript. Click any line to jump there; the playing line glows and stays in view. */
export function TranscriptView({
  segments,
  time,
  onSeek,
  live,
  canSeek,
}: {
  segments: Segment[];
  time: number;
  onSeek: (sec: number) => void;
  live?: { partial: string; label: string } | null;
  canSeek: boolean;
}) {
  const active = segmentAt(segments, time);
  const box = useRef<HTMLDivElement>(null);
  const [follow, setFollow] = useState(true);

  useEffect(() => {
    if (!follow || active < 0 || !box.current) return;
    const el = box.current.querySelector<HTMLElement>(`[data-i="${active}"]`);
    if (!el) return;
    const top = el.offsetTop - box.current.clientHeight / 3;
    box.current.scrollTo({ top, behavior: "smooth" });
  }, [active, follow]);

  useEffect(() => {
    if (live && box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [live, segments.length]);

  return (
    <div className="glass-panel flex min-h-0 flex-col rounded-3xl">
      <div className="flex items-center justify-between border-b border-white/5 px-5 py-3">
        <p className="text-sm font-semibold">Transcript</p>
        {canSeek && segments.length > 0 && (
          <label className="flex items-center gap-2 text-[11px] text-white/45">
            <input type="checkbox" checked={follow} onChange={(e) => setFollow(e.target.checked)} className="accent-cyan" />
            Follow playback
          </label>
        )}
      </div>
      <div ref={box} className="relative max-h-[58vh] min-h-48 overflow-y-auto px-2 py-2" onWheel={() => setFollow(false)} onTouchMove={() => setFollow(false)}>
        <Lines segments={segments} active={active} onSeek={onSeek} canSeek={canSeek} />
        {live && (
          <div className="flex gap-3 rounded-2xl px-3 py-2.5">
            <span className="mt-0.5 flex w-12 shrink-0 justify-end">
              <Loader2 className="size-3.5 animate-spin text-cyan" />
            </span>
            <p className="text-sm leading-relaxed text-cyan/90">
              {live.partial || <span className="text-white/40">{live.label}</span>}
              <span className="animate-blink ml-0.5 inline-block h-4 w-[2px] translate-y-0.5 bg-cyan" />
            </p>
          </div>
        )}
        {!segments.length && !live && <p className="p-6 text-center text-sm text-white/40">No speech found yet.</p>}
      </div>
    </div>
  );
}

const Lines = memo(function Lines({ segments, active, onSeek, canSeek }: { segments: Segment[]; active: number; onSeek: (s: number) => void; canSeek: boolean }) {
  return (
    <>
      {segments.map((s, i) => (
        <button
          key={`${s.start}-${i}`}
          data-i={i}
          type="button"
          disabled={!canSeek}
          onClick={() => onSeek(s.start)}
          className={`group flex w-full gap-3 rounded-2xl px-3 py-2 text-left transition ${
            i === active ? "bg-cyan/10 shadow-[inset_0_0_0_1px_rgb(6_182_212/0.35)]" : canSeek ? "hover:bg-white/5" : ""
          }`}
        >
          <span className={`w-12 shrink-0 pt-0.5 text-right font-mono text-[11px] tabular-nums ${i === active ? "text-cyan" : "text-white/35 group-hover:text-white/60"}`}>
            {formatClock(s.start)}
          </span>
          <span className={`text-sm leading-relaxed ${i === active ? "text-white" : "text-white/70"}`}>{s.text}</span>
        </button>
      ))}
    </>
  );
});
