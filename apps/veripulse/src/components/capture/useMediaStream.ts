"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export type StreamState = "idle" | "starting" | "live" | "error";

function describe(err: unknown): string {
  const name = (err as DOMException)?.name;
  if (name === "NotAllowedError") return "Permission was denied. Allow access in your browser's site settings, then try again.";
  if (name === "NotFoundError" || name === "OverconstrainedError") return "No matching camera or microphone was found on this device.";
  if (name === "NotReadableError") return "The device is busy in another app. Close it there and try again.";
  if (!navigator.mediaDevices?.getUserMedia) return "This browser can't access the camera or microphone (it needs https or localhost).";
  return (err as Error)?.message || "Could not start the device.";
}

/** getUserMedia with clean start/stop and automatic release of the hardware on unmount. */
export function useMediaStream() {
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [state, setState] = useState<StreamState>("idle");
  const [error, setError] = useState<string | null>(null);
  const ref = useRef<MediaStream | null>(null);

  const stop = useCallback(() => {
    ref.current?.getTracks().forEach((t) => t.stop());
    ref.current = null;
    setStream(null);
    setState("idle");
  }, []);

  const start = useCallback(
    async (constraints: MediaStreamConstraints) => {
      stop();
      setState("starting");
      setError(null);
      try {
        const s = await navigator.mediaDevices.getUserMedia(constraints);
        ref.current = s;
        setStream(s);
        setState("live");
        return s;
      } catch (err) {
        setError(describe(err));
        setState("error");
        return null;
      }
    },
    [stop],
  );

  useEffect(() => () => ref.current?.getTracks().forEach((t) => t.stop()), []);

  return { stream, state, error, start, stop };
}
