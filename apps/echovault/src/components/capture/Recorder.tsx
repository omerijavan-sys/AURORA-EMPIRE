"use client";

import { Loader2, Mic, Pause, Play, Square, Trash2 } from "lucide-react";
import { useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { formatClock } from "@/lib/transcript";
import { addAudio } from "@/lib/vault/actions";
import { useRecorder } from "./useRecorder";
import { Waveform } from "./Waveform";

export function Recorder({ onSaved }: { onSaved: (id: string) => void }) {
  const rec = useRecorder();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const live = rec.state === "recording" || rec.state === "paused";

  const finish = async () => {
    setSaving(true);
    setError(null);
    try {
      const r = await rec.stop();
      if (r) onSaved(await addAudio(r.blob, { source: "recording", mimeType: r.mimeType, durationSec: r.durationSec }));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className={`glass-panel relative overflow-hidden rounded-[32px] p-5 transition-shadow sm:p-7 ${rec.state === "recording" ? "glow-crimson" : ""}`} aria-label="Live recorder">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-white/40">Live recorder</p>
          <h2 className="mt-1 text-xl font-semibold tracking-tight">Voice notes, lectures & meetings</h2>
        </div>
        {rec.state === "recording" ? (
          <Badge tone="live">
            <span className="relative flex size-2">
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-crimson opacity-75" />
              <span className="relative inline-flex size-2 rounded-full bg-crimson" />
            </span>
            Rec
          </Badge>
        ) : rec.state === "paused" ? (
          <Badge tone="gold">Paused</Badge>
        ) : (
          <Badge>Ready</Badge>
        )}
      </div>

      <div className="relative mt-6 h-36 overflow-hidden rounded-3xl border border-white/5 bg-black/40 px-3 sm:h-44">
        <Waveform analyser={rec.analyser} paused={rec.state === "paused"} />
        <div className="pointer-events-none absolute inset-x-0 bottom-3 text-center font-mono text-3xl font-semibold tabular-nums tracking-tight text-white drop-shadow-[0_0_18px_rgb(239_68_68/0.6)] sm:text-4xl">
          {formatClock(rec.elapsed)}
        </div>
      </div>

      <div className="mt-6 flex items-center justify-center gap-5">
        {live && (
          <button
            type="button"
            onClick={rec.discard}
            className="grid size-12 place-items-center rounded-full border border-white/10 bg-white/5 text-white/70 transition hover:bg-white/10 hover:text-white active:scale-95"
            aria-label="Discard recording"
          >
            <Trash2 className="size-5" />
          </button>
        )}

        {!live ? (
          <button
            type="button"
            onClick={rec.start}
            disabled={rec.state === "requesting" || saving}
            className="group relative grid size-20 place-items-center rounded-full bg-crimson text-white shadow-[0_0_40px_-4px_rgb(239_68_68/0.8)] transition hover:brightness-110 active:scale-95 disabled:opacity-60"
            aria-label="Start recording"
          >
            <span className="absolute inset-0 rounded-full border-2 border-crimson/70 animate-pulse-ring" aria-hidden />
            {rec.state === "requesting" || saving ? <Loader2 className="size-8 animate-spin" /> : <Mic className="size-8" />}
          </button>
        ) : (
          <button
            type="button"
            onClick={finish}
            disabled={saving}
            className="relative grid size-20 place-items-center rounded-full bg-white text-black shadow-[0_0_40px_-6px_rgb(239_68_68/0.9)] transition active:scale-95"
            aria-label="Stop and transcribe"
          >
            {saving ? <Loader2 className="size-8 animate-spin" /> : <Square className="size-7 fill-current" />}
          </button>
        )}

        {live && (
          <button
            type="button"
            onClick={rec.state === "paused" ? rec.resume : rec.pause}
            className="grid size-12 place-items-center rounded-full border border-white/10 bg-white/5 text-white/80 transition hover:bg-white/10 active:scale-95"
            aria-label={rec.state === "paused" ? "Resume" : "Pause"}
          >
            {rec.state === "paused" ? <Play className="size-5" /> : <Pause className="size-5" />}
          </button>
        )}
      </div>
      <p className="mt-4 text-center text-xs text-white/45">
        {live ? "Stop to save it to your vault and transcribe it on this device." : "Tap to record. Saved only in this browser, never uploaded."}
      </p>
      {(rec.error || error) && <p className="mt-3 rounded-2xl border border-crimson/40 bg-crimson/10 p-3 text-center text-xs text-crimson">{rec.error || error}</p>}
    </section>
  );
}
