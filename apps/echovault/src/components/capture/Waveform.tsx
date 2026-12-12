"use client";

import { useEffect, useRef } from "react";

/**
 * Real-time frequency visualiser: mirrored crimson bars from the AnalyserNode's spectrum plus a thin
 * time-domain trace. When idle it breathes gently so the panel never looks dead.
 */
export function Waveform({ analyser, paused = false, className = "" }: { analyser: AnalyserNode | null; paused?: boolean; className?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    const g = el.getContext("2d");
    if (!g) return;
    let raf = 0;
    let w = 0;
    let h = 0;
    const resize = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      w = el.clientWidth;
      h = el.clientHeight;
      el.width = Math.round(w * dpr);
      el.height = Math.round(h * dpr);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(el);

    const freq = analyser ? new Uint8Array(analyser.frequencyBinCount) : null;
    const wave = analyser ? new Uint8Array(analyser.fftSize) : null;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const BARS = 56;
    const smooth = new Float32Array(BARS);

    const draw = (t: number) => {
      g.clearRect(0, 0, w, h);
      const mid = h / 2;
      const gap = 3;
      const barW = Math.max(2, (w - gap * (BARS - 1)) / BARS);

      if (analyser && freq && wave && !paused) {
        analyser.getByteFrequencyData(freq);
        analyser.getByteTimeDomainData(wave);
        // Speech lives in the lower part of the spectrum; spread ~80 Hz–5 kHz across the bars on a log-ish scale.
        const usable = Math.floor(freq.length * 0.45);
        for (let i = 0; i < BARS; i++) {
          const from = Math.floor(Math.pow(i / BARS, 1.6) * usable);
          const to = Math.max(from + 1, Math.floor(Math.pow((i + 1) / BARS, 1.6) * usable));
          let peak = 0;
          for (let k = from; k < to; k++) peak = Math.max(peak, freq[k]);
          const v = peak / 255;
          smooth[i] = smooth[i] * 0.6 + v * 0.4;
        }
      } else {
        for (let i = 0; i < BARS; i++) {
          const idle = reduced ? 0.04 : 0.035 + 0.03 * (Math.sin(t / 650 + i * 0.35) + 1) * 0.5;
          smooth[i] = smooth[i] * 0.85 + idle * 0.15;
        }
      }

      const grad = g.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, "rgba(248,113,113,0.95)");
      grad.addColorStop(0.5, "rgba(239,68,68,1)");
      grad.addColorStop(1, "rgba(248,113,113,0.95)");
      g.fillStyle = grad;
      g.shadowColor = "rgba(239,68,68,0.75)";
      g.shadowBlur = analyser && !paused ? 18 : 6;
      for (let i = 0; i < BARS; i++) {
        const bh = Math.max(2, smooth[i] * (h * 0.86));
        const x = i * (barW + gap);
        const r = Math.min(barW / 2, 3);
        g.beginPath();
        // roundRect needs Chrome 99; older Android WebViews draw square bars instead of stopping.
        if (g.roundRect) g.roundRect(x, mid - bh / 2, barW, bh, r);
        else g.rect(x, mid - bh / 2, barW, bh);
        g.fill();
      }
      g.shadowBlur = 0;

      if (analyser && wave && !paused) {
        g.strokeStyle = "rgba(255,255,255,0.35)";
        g.lineWidth = 1.2;
        g.beginPath();
        const step = wave.length / w;
        for (let x = 0; x < w; x++) {
          const v = (wave[Math.floor(x * step)] - 128) / 128;
          const y = mid + v * mid * 0.9;
          if (x) g.lineTo(x, y);
          else g.moveTo(x, y);
        }
        g.stroke();
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [analyser, paused]);

  return <canvas ref={canvas} className={`block h-full w-full ${className}`} aria-hidden />;
}
