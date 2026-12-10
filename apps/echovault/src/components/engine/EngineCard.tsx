"use client";

import { Cpu, Download, HardDriveDownload, Loader2, RotateCcw, TriangleAlert, Zap } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { formatBytes } from "@/lib/download";
import { WHISPER_MODEL_LABEL, WHISPER_MODEL_URL } from "@/lib/whisper/protocol";
import { engine, useEngine } from "@/lib/whisper/engine";

/** One-time model download / cache status, with the device (WebGPU or WASM) the engine ended up on. */
export function EngineCard({ compact = false }: { compact?: boolean }) {
  const { status } = useEngine();
  const [cached, setCached] = useState(false);
  useEffect(() => setCached(engine.cached()), [status.state]);

  const pct = status.state === "downloading" && status.total ? Math.min(100, (status.loaded / status.total) * 100) : null;

  return (
    <div className={`glass-panel rounded-3xl ${compact ? "p-4" : "p-5"}`}>
      <div className="flex items-start gap-3">
        <span
          className={`grid size-10 shrink-0 place-items-center rounded-2xl border ${
            status.state === "ready" ? "border-emerald/30 bg-emerald/10 text-emerald" : status.state === "error" ? "border-crimson/40 bg-crimson/10 text-crimson" : "border-cyan/30 bg-cyan/10 text-cyan"
          }`}
        >
          {status.state === "downloading" ? <Loader2 className="size-5 animate-spin" /> : status.state === "error" ? <TriangleAlert className="size-5" /> : <Cpu className="size-5" />}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">Local Whisper engine</p>
          <p className="mt-0.5 text-xs leading-relaxed text-white/50">
            {status.state === "ready" ? (
              <>
                Ready on <b className="text-white/80">{status.device === "webgpu" ? "WebGPU" : "WASM (CPU)"}</b>
                {status.fellBack && " (WebGPU wasn't usable here)"} · {status.dtype}. Audio never leaves this device.
              </>
            ) : status.state === "downloading" ? (
              pct === null ? "Preparing the model…" : `Downloading once, then cached in your browser · ${formatBytes(status.loaded)} of ${formatBytes(status.total)}`
            ) : status.state === "error" ? (
              status.message
            ) : cached ? (
              "Model is cached in this browser. It loads in seconds, even offline."
            ) : (
              <>
                One-time download of <a href={WHISPER_MODEL_URL} target="_blank" rel="noreferrer" className="underline decoration-white/30 underline-offset-2 hover:text-white">{WHISPER_MODEL_LABEL}</a> (~40–120 MB depending on your device), then it runs offline.
              </>
            )}
          </p>
        </div>
        {status.state === "idle" && (
          <Button variant="glass" className="!px-3 !py-2 text-xs" onClick={() => engine.load()}>
            {cached ? <Zap className="size-4 text-cyan" /> : <Download className="size-4 text-cyan" />}
            {cached ? "Warm up" : "Download"}
          </Button>
        )}
        {status.state === "error" && (
          <Button variant="glass" className="!px-3 !py-2 text-xs" onClick={() => engine.load()}>
            <RotateCcw className="size-4" /> Retry
          </Button>
        )}
      </div>
      {status.state === "downloading" && (
        <div className="mt-4">
          <div className="h-2 overflow-hidden rounded-full bg-white/10" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct ?? undefined} aria-label="Model download">
            {pct === null ? (
              <div className="shimmer animate-shimmer h-full w-full bg-cyan/40" />
            ) : (
              <div className="h-full rounded-full bg-gradient-to-r from-cyan to-emerald shadow-[0_0_16px_rgb(6_182_212/0.7)] transition-[width] duration-300" style={{ width: `${pct}%` }} />
            )}
          </div>
          <p className="mt-2 flex items-center gap-1.5 text-[11px] text-white/40">
            <HardDriveDownload className="size-3.5" /> First run only. Next time it loads from your browser&apos;s cache.
          </p>
        </div>
      )}
    </div>
  );
}
