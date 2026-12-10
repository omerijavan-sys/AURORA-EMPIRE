"use client";

import { Flame, Layers, ScanSearch } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { ELA_BLOCK } from "@/lib/forensics/ela-core";
import type { ElaResult } from "@/lib/forensics/ela";
import { LayerCard } from "./LayerCard";
import type { Step } from "./useForensics";

function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      role="switch"
      aria-checked={on}
      onClick={() => onChange(!on)}
      className={`flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium transition ${on ? "border-cyan/40 bg-cyan/10 text-cyan" : "border-white/10 bg-white/5 text-white/55"}`}
    >
      <span className={`relative h-4 w-7 rounded-full transition ${on ? "bg-cyan" : "bg-white/20"}`}>
        <span className={`absolute top-0.5 size-3 rounded-full bg-black transition-all ${on ? "left-3.5" : "left-0.5"}`} />
      </span>
      {label}
    </button>
  );
}

function Slider({ label, value, min, max, step = 1, suffix, onChange }: { label: string; value: number; min: number; max: number; step?: number; suffix: string; onChange: (v: number) => void }) {
  return (
    <label className="flex min-w-[10rem] flex-1 items-center gap-3 text-xs text-white/55">
      <span className="w-24 shrink-0">{label}</span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="flex-1 accent-cyan" />
      <span className="w-10 text-right font-mono tabular-nums text-white/80">
        {value}
        {suffix}
      </span>
    </label>
  );
}

/** The image with the ELA heatmap and hotspot outlines drawn over it. Amplification is a CSS brightness multiplier on the raw difference, so it updates instantly. */
function ElaViewer({ src, ela }: { src: string; ela: ElaResult }) {
  const heat = useRef<HTMLCanvasElement>(null);
  const spots = useRef<HTMLCanvasElement>(null);
  const [overlay, setOverlay] = useState(true);
  const [hotspots, setHotspots] = useState(true);
  const [amplify, setAmplify] = useState(18);
  const [opacity, setOpacity] = useState(85);
  const { stats, diff } = ela;

  useEffect(() => {
    const c = heat.current;
    if (!c) return;
    c.width = diff.width;
    c.height = diff.height;
    c.getContext("2d")?.putImageData(diff, 0, 0);
  }, [diff]);

  useEffect(() => {
    const c = spots.current;
    if (!c) return;
    c.width = stats.width;
    c.height = stats.height;
    const ctx = c.getContext("2d")!;
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.lineWidth = Math.max(2, stats.width / 400);
    for (let i = 0; i < stats.hotBlocks.length; i++) {
      const v = stats.hotBlocks[i];
      if (!v) continue;
      const x = (i % stats.blockCols) * ELA_BLOCK;
      const y = Math.floor(i / stats.blockCols) * ELA_BLOCK;
      // clusters (likely splices) in solid crimson, isolated outliers (usually edges) faintly
      ctx.fillStyle = v === 2 ? "rgba(239,68,68,0.22)" : "rgba(245,158,11,0.08)";
      ctx.strokeStyle = v === 2 ? "#ef4444" : "rgba(245,158,11,0.45)";
      ctx.fillRect(x, y, ELA_BLOCK, ELA_BLOCK);
      ctx.strokeRect(x, y, ELA_BLOCK, ELA_BLOCK);
    }
  }, [stats]);

  return (
    <div className="space-y-3">
      <div className="relative overflow-hidden rounded-2xl border border-white/10 bg-black">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt="Analyzed image" className="block w-full" />
        <canvas
          ref={heat}
          className="pointer-events-none absolute inset-0 size-full transition-opacity"
          style={{ filter: `brightness(${amplify})`, opacity: overlay ? opacity / 100 : 0 }}
        />
        <canvas ref={spots} className="pointer-events-none absolute inset-0 size-full transition-opacity" style={{ opacity: hotspots ? 1 : 0 }} />
        <span className="absolute left-3 top-3 rounded-full bg-black/60 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-white/80 backdrop-blur">
          {overlay ? `ELA heatmap · ${amplify}×` : "Original"}
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Toggle on={overlay} onChange={setOverlay} label="ELA heatmap" />
        <Toggle on={hotspots} onChange={setHotspots} label="Hotspot boxes" />
      </div>
      <div className="flex flex-wrap gap-x-6 gap-y-2">
        <Slider label="Amplification" value={amplify} min={5} max={30} suffix="×" onChange={setAmplify} />
        <Slider label="Heatmap opacity" value={opacity} min={10} max={100} step={5} suffix="%" onChange={setOpacity} />
      </div>
    </div>
  );
}

export function ElaLayer({ step, src }: { step: Step<ElaResult>; src: string }) {
  let status = "Analyzing pixels…";
  let tone: "ok" | "warn" | "bad" | "neutral" | "busy" = "busy";
  if (step.state === "error") [status, tone] = ["Not available", "neutral"];
  if (step.state === "done") {
    const a = step.value.stats.anomaly;
    [status, tone] = a >= 0.5 ? ["Strong hotspots", "bad"] : a > 0.1 ? ["Some hotspots", "warn"] : ["Even error", "ok"];
  }

  return (
    <LayerCard index={2} icon={ScanSearch} title="Error Level Analysis heatmap" subtitle="Re-compress at JPEG 90%, amplify the pixel difference" status={status} tone={tone} defaultOpen>
      {step.state === "pending" && (
        <div className="grid aspect-video place-items-center rounded-2xl border border-white/10 bg-black/40 text-sm text-white/50">
          <span className="flex items-center gap-2">
            <Flame className="size-4 animate-pulse text-gold" /> Re-compressing and diffing every pixel in a background worker…
          </span>
        </div>
      )}
      {step.state === "error" && <p className="text-sm text-white/55">{step.message}</p>}
      {step.state === "done" && (
        <div className="space-y-4">
          <ElaViewer src={src} ela={step.value} />
          <div className="grid gap-2 sm:grid-cols-4">
            {[
              ["Mean error", `${step.value.stats.meanError.toFixed(2)} / 255`],
              ["Peak error", `${step.value.stats.maxError.toFixed(0)} / 255`],
              ["Clustered hotspots", `${(step.value.stats.hotFraction * 100).toFixed(1)}%`],
              ["Analyzed at", `${step.value.stats.width}×${step.value.stats.height}${step.value.downscaled ? " (scaled)" : ""}`],
            ].map(([k, v]) => (
              <div key={k} className="rounded-2xl border border-white/5 bg-black/30 px-3 py-2.5">
                <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-white/40">{k}</p>
                <p className="mt-0.5 font-mono text-[13px] text-white/85">{v}</p>
              </div>
            ))}
          </div>
          <p className="flex gap-2 text-xs leading-relaxed text-white/45">
            <Layers className="mt-0.5 size-3.5 shrink-0" />
            How to read it: an untouched photo shows a fairly even texture, brighter on sharp edges and text. A pasted or retouched area
            often glows much brighter (or darker) than similar surfaces around it. PNGs, screenshots and images saved many times can look
            noisy everywhere, so judge regions relative to each other. Red boxes mark clusters of outlier blocks; faint amber boxes are
            isolated outliers, usually edges. Ran in the {step.value.ranIn}.
          </p>
        </div>
      )}
    </LayerCard>
  );
}
