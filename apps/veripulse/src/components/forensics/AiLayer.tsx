"use client";

import { BrainCircuit, Cpu, Download, RefreshCw, Zap } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { useAiStatus, type AiResult } from "@/lib/forensics/ai";
import { AI_MODEL_LABEL, AI_MODEL_URL } from "@/lib/forensics/ai-protocol";
import { formatBytes } from "@/lib/format";
import { LayerCard } from "./LayerCard";
import type { Step } from "./useForensics";

export function AiLayer({ step, onRun }: { step: Step<AiResult> | { state: "idle" }; onRun: () => void }) {
  const status = useAiStatus();
  const loading = status.state === "loading";

  let pill = "Not run";
  let tone: "ok" | "warn" | "bad" | "neutral" | "busy" = "neutral";
  if (step.state === "pending") [pill, tone] = [loading && status.total ? "Downloading model" : "Running", "busy"];
  if (step.state === "error") [pill, tone] = ["Failed", "neutral"];
  if (step.state === "done") {
    const p = step.value.probabilityAi;
    [pill, tone] = p >= 0.85 ? [`${Math.round(p * 100)}% AI-like`, "bad"] : p >= 0.5 ? [`${Math.round(p * 100)}% AI-like`, "warn"] : [`${Math.round(p * 100)}% AI-like`, "ok"];
  }

  const pct = loading && status.total ? Math.min(100, (status.loaded / status.total) * 100) : 0;

  return (
    <LayerCard index={3} icon={BrainCircuit} title="Local AI authenticity model" subtitle={`${AI_MODEL_LABEL} · runs in your browser`} status={pill} tone={tone} defaultOpen>
      <div className="space-y-4">
        {step.state === "idle" && (
          <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
            <p className="text-sm text-white/70">
              The model downloads once (about 25–40 MB, depending on your device) from the Hugging Face Hub, then is cached in this
              browser and works offline. Your image never leaves the device.
            </p>
            <Button variant="primary" className="mt-3" onClick={onRun}>
              <Download className="size-4" /> Download model & analyze
            </Button>
          </div>
        )}

        {step.state === "pending" && (
          <div className="rounded-2xl border border-cyan/20 bg-cyan/5 p-4">
            <div className="flex items-center justify-between text-xs text-white/60">
              <span>{loading ? (status.total ? "Downloading model weights" : "Preparing the model") : "Classifying in a background worker"}</span>
              {loading && status.total > 0 && (
                <span className="font-mono tabular-nums">
                  {formatBytes(status.loaded)} / {formatBytes(status.total)}
                </span>
              )}
            </div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/10">
              <div
                className={`h-full rounded-full bg-gradient-to-r from-emerald to-cyan transition-[width] duration-300 ${!loading || !status.total ? "w-1/3 animate-pulse" : ""}`}
                style={loading && status.total ? { width: `${pct}%` } : undefined}
              />
            </div>
          </div>
        )}

        {step.state === "error" && (
          <div className="rounded-2xl border border-crimson/30 bg-crimson/10 p-4 text-sm text-crimson">
            The local model couldn&apos;t run: {step.message}
            <Button className="mt-3" onClick={onRun}>
              <RefreshCw className="size-4" /> Try again
            </Button>
          </div>
        )}

        {step.state === "done" && (
          <div className="space-y-3">
            <div>
              <div className="flex items-baseline justify-between">
                <p className="text-sm text-white/70">Probability the image is AI-generated</p>
                <p className="font-mono text-2xl font-semibold tabular-nums">{(step.value.probabilityAi * 100).toFixed(1)}%</p>
              </div>
              <div className="relative mt-2 h-3 overflow-hidden rounded-full bg-gradient-to-r from-cyan/40 via-gold/40 to-crimson/50">
                <span
                  className="absolute top-1/2 size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-black bg-white shadow"
                  style={{ left: `${step.value.probabilityAi * 100}%` }}
                />
              </div>
              <div className="mt-1 flex justify-between text-[10px] uppercase tracking-wider text-white/35">
                <span>Looks organic</span>
                <span>Looks generated</span>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Badge tone={step.value.device === "webgpu" ? "verified" : "neutral"} icon={step.value.device === "webgpu" ? Zap : Cpu}>
                {step.value.device === "webgpu" ? "WebGPU accelerated" : "WASM (CPU)"}
              </Badge>
              {status.state === "ready" && status.fellBack && <Badge>WebGPU unavailable, used WASM</Badge>}
              <Badge>{step.value.ms} ms</Badge>
            </div>
          </div>
        )}

        <p className="text-xs leading-relaxed text-white/45">
          This is a statistical classifier, not proof. It was trained on images from thousands of generators but can miss new ones,
          and heavy compression, filters, screenshots and upscaling can push real photos toward &quot;AI&quot;. VeriPulse weights it
          alongside metadata and ELA.{" "}
          <a href={AI_MODEL_URL} target="_blank" rel="noreferrer" className="underline decoration-white/20 hover:text-white">
            Model card
          </a>
        </p>
      </div>
    </LayerCard>
  );
}
