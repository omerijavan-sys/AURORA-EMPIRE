"use client";

import { Camera, RefreshCw, SwitchCamera } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { useMediaStream } from "./useMediaStream";

export interface Captured {
  blob: Blob;
  capturedAtMs: number;
}

/** Live viewfinder. Grabs one raw frame from the sensor stream as a lossless PNG — no gallery, no file picker. */
export function PhotoCapture({ onCapture, busy }: { onCapture: (c: Captured) => void; busy: boolean }) {
  const video = useRef<HTMLVideoElement>(null);
  const [facing, setFacing] = useState<"environment" | "user">("environment");
  const [flash, setFlash] = useState(false);
  const { stream, state, error, start } = useMediaStream();

  useEffect(() => {
    void start({ video: { facingMode: { ideal: facing }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
  }, [facing, start]);

  useEffect(() => {
    if (video.current && stream) {
      video.current.srcObject = stream;
      void video.current.play().catch(() => {});
    }
  }, [stream]);

  const snap = () => {
    const v = video.current;
    if (!v || !v.videoWidth) return;
    const canvas = document.createElement("canvas");
    canvas.width = v.videoWidth;
    canvas.height = v.videoHeight;
    canvas.getContext("2d")?.drawImage(v, 0, 0);
    const capturedAtMs = Date.now();
    setFlash(true);
    setTimeout(() => setFlash(false), 180);
    canvas.toBlob((blob) => blob && onCapture({ blob, capturedAtMs }), "image/png");
  };

  return (
    <div className="space-y-4">
      <div className="relative aspect-[4/3] overflow-hidden rounded-3xl border border-white/10 bg-black">
        <video
          ref={video}
          playsInline
          muted
          className={`size-full object-cover ${facing === "user" ? "-scale-x-100" : ""} ${state === "live" ? "opacity-100" : "opacity-0"} transition-opacity`}
        />
        {state === "live" && (
          <>
            <div className="pointer-events-none absolute inset-4 rounded-2xl border border-white/15" />
            <div className="pointer-events-none absolute inset-x-0 top-0 h-1/3 animate-scan bg-gradient-to-b from-transparent via-cyan/10 to-transparent" />
            <div className="absolute left-4 top-4 flex items-center gap-2 rounded-full bg-black/50 px-3 py-1 text-[11px] font-semibold text-white/85 backdrop-blur">
              <span className="relative flex size-2">
                <span className="absolute inset-0 animate-pulse-ring rounded-full bg-crimson" />
                <span className="relative size-2 rounded-full bg-crimson" />
              </span>
              LIVE SENSOR
            </div>
          </>
        )}
        {state !== "live" && (
          <div className="absolute inset-0 grid place-items-center p-6 text-center">
            {state === "error" ? (
              <div className="max-w-sm space-y-3">
                <p className="text-sm text-crimson">{error}</p>
                <Button onClick={() => void start({ video: { facingMode: { ideal: facing } }, audio: false })}>
                  <RefreshCw className="size-4" /> Try again
                </Button>
              </div>
            ) : (
              <p className="text-sm text-white/45">Starting camera…</p>
            )}
          </div>
        )}
        {flash && <div className="absolute inset-0 bg-white/80" />}
      </div>

      <div className="flex items-center justify-center gap-6">
        <Button
          variant="glass"
          className="size-12 !p-0"
          onClick={() => setFacing((f) => (f === "user" ? "environment" : "user"))}
          aria-label="Switch camera"
          disabled={busy}
        >
          <SwitchCamera className="size-5" />
        </Button>
        <button
          type="button"
          onClick={snap}
          disabled={state !== "live" || busy}
          aria-label="Capture and sign photo"
          className="group relative grid size-20 place-items-center rounded-full border-4 border-white/80 transition active:scale-95 disabled:opacity-40"
        >
          <span className="size-[60px] rounded-full bg-gradient-to-br from-emerald to-cyan shadow-[0_0_30px_rgb(6_182_212/0.5)] transition group-hover:scale-105" />
          <Camera className="absolute size-6 text-black" />
        </button>
        <span className="size-12" />
      </div>
    </div>
  );
}
