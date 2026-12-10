"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export type RecorderState = "idle" | "requesting" | "recording" | "paused" | "error";

const MIME_PREFS = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4;codecs=mp4a.40.2", "audio/mp4", "audio/ogg;codecs=opus", "audio/ogg"];

export function pickMime(): string | undefined {
  if (typeof MediaRecorder === "undefined") return undefined;
  return MIME_PREFS.find((m) => MediaRecorder.isTypeSupported(m));
}

export interface Recording {
  blob: Blob;
  mimeType: string;
  durationSec: number;
}

/** MediaRecorder + an AnalyserNode for the live waveform. Audio stays in memory until the caller saves it locally. */
export function useRecorder() {
  const [state, setState] = useState<RecorderState>("idle");
  const [error, setError] = useState<string | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [analyser, setAnalyser] = useState<AnalyserNode | null>(null);

  const media = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const ctx = useRef<AudioContext | null>(null);
  const chunks = useRef<Blob[]>([]);
  const clock = useRef({ startedAt: 0, accumulated: 0 });
  const timer = useRef<number | null>(null);
  const stopResolve = useRef<((r: Recording | null) => void) | null>(null);

  const teardown = useCallback(() => {
    if (timer.current) window.clearInterval(timer.current);
    timer.current = null;
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
    ctx.current?.close().catch(() => {});
    ctx.current = null;
    setAnalyser(null);
  }, []);

  useEffect(() => teardown, [teardown]);

  const now = () => clock.current.accumulated + (clock.current.startedAt ? (performance.now() - clock.current.startedAt) / 1000 : 0);

  const start = useCallback(async () => {
    setError(null);
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setState("error");
      setError("This browser can't record audio. Drop an audio file instead.");
      return;
    }
    setState("requesting");
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
      stream.current = s;
      const audioCtx = new AudioContext();
      ctx.current = audioCtx;
      const node = audioCtx.createAnalyser();
      node.fftSize = 2048;
      node.smoothingTimeConstant = 0.78;
      audioCtx.createMediaStreamSource(s).connect(node);
      setAnalyser(node);

      const mimeType = pickMime();
      const rec = new MediaRecorder(s, mimeType ? { mimeType, audioBitsPerSecond: 64_000 } : undefined);
      media.current = rec;
      chunks.current = [];
      rec.ondataavailable = (e) => e.data.size && chunks.current.push(e.data);
      rec.onstop = () => {
        const type = rec.mimeType || mimeType || "audio/webm";
        const durationSec = now();
        clock.current = { startedAt: 0, accumulated: 0 };
        const blob = new Blob(chunks.current, { type });
        chunks.current = [];
        teardown();
        setState("idle");
        setElapsed(0);
        stopResolve.current?.(blob.size ? { blob, mimeType: type, durationSec } : null);
        stopResolve.current = null;
      };
      // A 1 s timeslice keeps memory flat on long lectures and means a crash loses at most a second.
      rec.start(1000);
      clock.current = { startedAt: performance.now(), accumulated: 0 };
      timer.current = window.setInterval(() => setElapsed(now()), 250);
      setState("recording");
    } catch (err) {
      teardown();
      setState("error");
      const name = (err as DOMException)?.name;
      setError(
        name === "NotAllowedError"
          ? "Microphone access was blocked. Allow it in your browser's site settings, or drop an audio file instead."
          : name === "NotFoundError"
            ? "No microphone was found."
            : (err as Error).message || "Couldn't start recording.",
      );
    }
  }, [teardown]);

  const pause = useCallback(() => {
    if (media.current?.state !== "recording") return;
    media.current.pause();
    clock.current = { startedAt: 0, accumulated: now() };
    void ctx.current?.suspend();
    setState("paused");
  }, []);

  const resume = useCallback(() => {
    if (media.current?.state !== "paused") return;
    media.current.resume();
    clock.current.startedAt = performance.now();
    void ctx.current?.resume();
    setState("recording");
  }, []);

  const stop = useCallback(
    () =>
      new Promise<Recording | null>((resolve) => {
        const rec = media.current;
        if (!rec || rec.state === "inactive") return resolve(null);
        stopResolve.current = resolve;
        rec.stop();
      }),
    [],
  );

  const discard = useCallback(() => {
    const rec = media.current;
    stopResolve.current = null;
    if (rec && rec.state !== "inactive") {
      rec.onstop = () => {
        chunks.current = [];
        clock.current = { startedAt: 0, accumulated: 0 };
        teardown();
        setState("idle");
        setElapsed(0);
      };
      rec.stop();
    }
  }, [teardown]);

  return { state, error, elapsed, analyser, start, pause, resume, stop, discard };
}
