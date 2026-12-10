"use client";

import { Check, Flashlight, FlashlightOff, Loader2, SwitchCamera, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { videoToImg } from "@/lib/image/canvas";
import { FULL_QUAD, detectDocument, type Quad } from "@/lib/image/geometry";
import type { DraftPage } from "@/lib/scan/actions";
import { draftFromImg } from "@/lib/scan/draft";

/**
 * Full-screen camera with a live gold edge guide. Each shutter press adds a page; tap the check when done.
 * Uses getUserMedia with the back camera; the torch button appears where the device supports it.
 */
export function CameraCapture({ onPage, onClose, count }: { onPage: (p: DraftPage) => void; onClose: () => void; count: number }) {
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const [facing, setFacing] = useState<"environment" | "user">("environment");
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [quad, setQuad] = useState<Quad | null>(null);
  const [torch, setTorch] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [flash, setFlash] = useState(false);
  const area = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState<{ w: number; h: number } | null>(null);

  // Size the preview box to the video's aspect ratio so the edge guide lines up with the picture exactly.
  useEffect(() => {
    if (!ready) return;
    const measure = () => {
      const v = video.current;
      const a = area.current;
      if (!v || !a || !v.videoWidth) return;
      const r = a.getBoundingClientRect();
      const s = Math.min(r.width / v.videoWidth, r.height / v.videoHeight);
      setFit({ w: Math.floor(v.videoWidth * s), h: Math.floor(v.videoHeight * s) });
    };
    measure();
    const ro = new ResizeObserver(measure);
    if (area.current) ro.observe(area.current);
    video.current?.addEventListener("resize", measure);
    const v = video.current;
    return () => {
      ro.disconnect();
      v?.removeEventListener("resize", measure);
    };
  }, [ready]);

  useEffect(() => {
    let cancelled = false;
    setReady(false);
    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error("This browser can't open the camera. Upload a photo instead.");
        const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: facing }, width: { ideal: 2560 }, height: { ideal: 1440 } }, audio: false });
        if (cancelled) return s.getTracks().forEach((t) => t.stop());
        stream.current = s;
        const v = video.current!;
        v.srcObject = s;
        await v.play().catch(() => {});
        const caps = (s.getVideoTracks()[0]?.getCapabilities?.() ?? {}) as MediaTrackCapabilities & { torch?: boolean };
        setTorch(caps.torch ? false : null);
        setReady(true);
        setError(null);
      } catch (err) {
        const e = err as DOMException;
        setError(e.name === "NotAllowedError" ? "Camera permission was denied. Allow the camera in your browser settings, or upload a photo." : e.name === "NotFoundError" ? "No camera found. Upload a photo instead." : e.message);
      }
    })();
    return () => {
      cancelled = true;
      stream.current?.getTracks().forEach((t) => t.stop());
      stream.current = null;
    };
  }, [facing]);

  // Live edge guide: detect the page on a tiny frame a few times a second.
  useEffect(() => {
    if (!ready) return;
    const small = document.createElement("canvas");
    const ctx = small.getContext("2d", { willReadFrequently: true })!;
    const id = window.setInterval(() => {
      const v = video.current;
      if (!v || !v.videoWidth) return;
      const s = 200 / Math.max(v.videoWidth, v.videoHeight);
      small.width = Math.round(v.videoWidth * s);
      small.height = Math.round(v.videoHeight * s);
      ctx.drawImage(v, 0, 0, small.width, small.height);
      const det = detectDocument(ctx.getImageData(0, 0, small.width, small.height));
      setQuad(det.confidence >= 0.25 ? det.quad : null);
    }, 350);
    return () => window.clearInterval(id);
  }, [ready]);

  const toggleTorch = async () => {
    const track = stream.current?.getVideoTracks()[0];
    if (!track || torch === null) return;
    try {
      await track.applyConstraints({ advanced: [{ torch: !torch } as MediaTrackConstraintSet] });
      setTorch(!torch);
    } catch {
      setTorch(null);
    }
  };

  const shoot = useCallback(async () => {
    const v = video.current;
    if (!v || !v.videoWidth || busy) return;
    setBusy(true);
    setFlash(true);
    setTimeout(() => setFlash(false), 160);
    try {
      const img = videoToImg(v);
      const page = await draftFromImg(img);
      // Prefer the guide the user saw when it was confident; otherwise the fresh detection (or the whole frame).
      if (quad && page.edit.quad === FULL_QUAD) page.edit.quad = quad;
      navigator.vibrate?.(30);
      onPage(page);
    } finally {
      setBusy(false);
    }
  }, [busy, onPage, quad]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === " " || e.key === "Enter") {
        e.preventDefault();
        void shoot();
      }
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [shoot, onClose]);

  const pts = quad?.map((p) => `${p.x * 1000},${p.y * 1000}`).join(" ");

  return createPortal(
    <div className="fixed inset-0 z-50 flex flex-col bg-black" role="dialog" aria-modal="true" aria-label="Camera">
      <div ref={area} className="relative grid flex-1 place-items-center overflow-hidden">
        <div className="relative" style={fit ? { width: fit.w, height: fit.h } : { width: "100%", height: "100%" }}>
          <video ref={video} playsInline muted className="absolute inset-0 size-full object-cover" />
          {ready && (
            <svg viewBox="0 0 1000 1000" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 size-full">
              {pts ? (
                <>
                  <polygon points={pts} fill="rgb(245 158 11 / 0.12)" stroke="#f59e0b" strokeWidth="3" vectorEffect="non-scaling-stroke" />
                  {quad!.map((p, i) => (
                    <circle key={i} cx={p.x * 1000} cy={p.y * 1000} r="9" fill="#f59e0b" stroke="white" strokeWidth="2" vectorEffect="non-scaling-stroke" />
                  ))}
                </>
              ) : (
                <g fill="none" stroke="rgb(245 158 11 / 0.7)" strokeWidth="4" strokeLinecap="round" vectorEffect="non-scaling-stroke">
                  <path d="M100 160 V100 H160" />
                  <path d="M840 100 H900 V160" />
                  <path d="M900 840 V900 H840" />
                  <path d="M160 900 H100 V840" />
                </g>
              )}
            </svg>
          )}
        </div>
        {ready && <div aria-hidden className="animate-scan pointer-events-none absolute inset-x-0 top-0 h-1/3 bg-gradient-to-b from-transparent via-cyan/10 to-transparent" />}
        {flash && <div aria-hidden className="absolute inset-0 bg-white/70" />}
        {!ready && !error && (
          <div className="absolute inset-0 grid place-items-center text-white/60">
            <Loader2 className="size-8 animate-spin" />
          </div>
        )}
        {error && (
          <div className="absolute inset-0 grid place-items-center p-6">
            <p className="max-w-sm rounded-2xl border border-crimson/40 bg-crimson/10 p-4 text-center text-sm text-crimson">{error}</p>
          </div>
        )}
        <div className="absolute inset-x-0 top-0 flex items-center justify-between p-4 pt-[max(env(safe-area-inset-top),1rem)]">
          <button onClick={onClose} className="glass grid size-11 place-items-center rounded-full" aria-label="Close camera">
            <X className="size-5" />
          </button>
          <p className="glass rounded-full px-3 py-1.5 text-xs font-medium text-white/80">{quad ? "Page found, hold steady" : "Point at a document on a darker surface"}</p>
          {torch !== null ? (
            <button onClick={toggleTorch} className={`glass grid size-11 place-items-center rounded-full ${torch ? "text-gold" : ""}`} aria-label={torch ? "Turn torch off" : "Turn torch on"}>
              {torch ? <Flashlight className="size-5" /> : <FlashlightOff className="size-5" />}
            </button>
          ) : (
            <span className="size-11" />
          )}
        </div>
      </div>
      <div className="pb-safe flex items-center justify-between gap-6 bg-black px-8 pt-5">
        <button onClick={() => setFacing((f) => (f === "environment" ? "user" : "environment"))} className="glass grid size-12 place-items-center rounded-full" aria-label="Switch camera">
          <SwitchCamera className="size-5" />
        </button>
        <button onClick={shoot} disabled={!ready || busy} aria-label="Take photo" className="relative grid size-20 place-items-center rounded-full border-4 border-white/90 transition active:scale-95 disabled:opacity-40">
          <span className={`size-[3.9rem] rounded-full ${quad ? "bg-gold" : "bg-white"} transition`} />
          {busy && <Loader2 className="absolute size-6 animate-spin text-black" />}
        </button>
        <button onClick={onClose} disabled={!count} className="relative grid size-12 place-items-center rounded-full bg-gold text-black disabled:bg-white/10 disabled:text-white/40" aria-label={`Done, ${count} page${count === 1 ? "" : "s"}`}>
          <Check className="size-5" />
          {count > 0 && <span className="absolute -right-1 -top-1 grid size-5 place-items-center rounded-full bg-cyan text-[10px] font-bold text-black">{count}</span>}
        </button>
      </div>
    </div>,
    document.body,
  );
}
