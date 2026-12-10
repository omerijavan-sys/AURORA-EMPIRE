"use client";

import { Mic, Square } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { formatDuration } from "@/lib/format";
import type { Captured } from "./PhotoCapture";
import { useMediaStream } from "./useMediaStream";

const MAX_SECONDS = 60;
const BARS = 40;

function pickMimeType(): string | undefined {
  const options = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"];
  return options.find((t) => typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(t));
}

/** Short live voice note straight from the microphone, with a level meter. Stops itself after 60 s. */
export function VoiceRecorder({ onCapture, busy }: { onCapture: (c: Captured) => void; busy: boolean }) {
  const { error, start, stop } = useMediaStream();
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [levels, setLevels] = useState<number[]>(() => Array(BARS).fill(0.04));
  const recorder = useRef<MediaRecorder | null>(null);
  const audioCtx = useRef<AudioContext | null>(null);
  const raf = useRef(0);
  const timer = useRef(0);

  const cleanup = () => {
    cancelAnimationFrame(raf.current);
    clearInterval(timer.current);
    void audioCtx.current?.close().catch(() => {});
    audioCtx.current = null;
    stop();
  };

  // Leaving the tab mid-recording discards the take and releases the microphone.
  useEffect(() => () => {
    const rec = recorder.current;
    if (rec && rec.state !== "inactive") {
      rec.onstop = null;
      rec.stop();
    }
    cancelAnimationFrame(raf.current);
    clearInterval(timer.current);
    void audioCtx.current?.close().catch(() => {});
  }, []);

  const begin = async () => {
    const stream = await start({ audio: { echoCancellation: true, noiseSuppression: false }, video: false });
    if (!stream) return;
    const mimeType = pickMimeType();
    const rec = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
    const chunks: Blob[] = [];
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    rec.onstop = () => {
      const capturedAtMs = Date.now();
      const blob = new Blob(chunks, { type: rec.mimeType || mimeType || "audio/webm" });
      setRecording(false);
      cleanup();
      setLevels(Array(BARS).fill(0.04));
      if (blob.size) onCapture({ blob, capturedAtMs });
    };
    recorder.current = rec;

    const ctx = new AudioContext();
    audioCtx.current = ctx;
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 512;
    ctx.createMediaStreamSource(stream).connect(analyser);
    const data = new Uint8Array(analyser.fftSize);
    const tick = () => {
      analyser.getByteTimeDomainData(data);
      let peak = 0;
      for (const v of data) peak = Math.max(peak, Math.abs(v - 128) / 128);
      setLevels((prev) => [...prev.slice(1), Math.max(0.04, Math.min(1, peak * 1.8))]);
      raf.current = requestAnimationFrame(tick);
    };
    tick();

    const startedAt = Date.now();
    setElapsed(0);
    timer.current = window.setInterval(() => {
      const s = (Date.now() - startedAt) / 1000;
      setElapsed(s);
      if (s >= MAX_SECONDS && rec.state === "recording") rec.stop();
    }, 200);
    rec.start(250);
    setRecording(true);
  };

  return (
    <div className="space-y-5">
      <div className="relative flex aspect-[4/3] flex-col items-center justify-center overflow-hidden rounded-3xl border border-white/10 bg-black/60 p-6">
        <div className="flex h-28 w-full max-w-md items-center justify-center gap-[3px]">
          {levels.map((l, i) => (
            <span
              key={i}
              className={`w-1.5 rounded-full transition-[height] duration-75 ${recording ? "bg-gradient-to-t from-emerald to-cyan" : "bg-white/15"}`}
              style={{ height: `${Math.round(l * 100)}%` }}
            />
          ))}
        </div>
        <p className="mt-6 font-mono text-3xl tabular-nums tracking-tight">{formatDuration(elapsed)}</p>
        <p className="mt-1 text-xs text-white/40">
          {recording ? `Recording live · stops at ${formatDuration(MAX_SECONDS)}` : "Tap the mic to record a voice note"}
        </p>
        {error && <p className="mt-3 max-w-sm text-center text-sm text-crimson">{error}</p>}
      </div>

      <div className="flex justify-center">
        <button
          type="button"
          onClick={() => (recording ? recorder.current?.stop() : void begin())}
          disabled={busy}
          aria-label={recording ? "Stop and sign recording" : "Start recording"}
          className="relative grid size-20 place-items-center rounded-full border-4 border-white/80 transition active:scale-95 disabled:opacity-40"
        >
          {recording && <span className="absolute inset-0 animate-pulse-ring rounded-full bg-crimson/50" />}
          <span
            className={`relative grid place-items-center transition-all ${
              recording ? "size-8 rounded-lg bg-crimson" : "size-[60px] rounded-full bg-gradient-to-br from-emerald to-cyan"
            }`}
          >
            {recording ? <Square className="size-4 fill-white text-white" /> : <Mic className="size-6 text-black" />}
          </span>
        </button>
      </div>
    </div>
  );
}
