"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { sha256Blob, type VerificationResult } from "@/lib/crypto";
import { localAi, useAiStatus, type AiResult } from "@/lib/forensics/ai";
import { runEla, type ElaResult } from "@/lib/forensics/ela";
import { analyzeMetadata, type MetadataReport } from "@/lib/forensics/metadata";
import { computeTrustScore, type TrustScore } from "@/lib/forensics/score";

export type Step<T> = { state: "pending" } | { state: "done"; value: T } | { state: "error"; message: string };

export interface ForensicsState {
  sha256: string | null;
  metadata: Step<MetadataReport>;
  ela: Step<ElaResult>;
  ai: Step<AiResult> | { state: "idle" };
  trust: TrustScore;
  runAi: () => void;
}

const pending = { state: "pending" } as const;

export function isImageFile(file: File): boolean {
  return file.type.startsWith("image/") || /\.(jpe?g|png|webp|gif|bmp|avif|heic|heif|tiff?)$/i.test(file.name);
}

/** Runs the three forensic layers for one image. Heavy work happens in Web Workers; results stream in as they finish. */
export function useForensics(file: File, receipt: VerificationResult | null): ForensicsState {
  const [sha256, setSha] = useState<string | null>(null);
  const [metadata, setMetadata] = useState<Step<MetadataReport>>(pending);
  const [ela, setEla] = useState<Step<ElaResult>>(pending);
  const [ai, setAi] = useState<Step<AiResult> | { state: "idle" }>({ state: "idle" });
  const aiStatus = useAiStatus();
  const token = useRef(0);

  const runAi = useCallback(() => {
    const t = token.current;
    setAi(pending);
    localAi
      .classify(file)
      .then((r) => t === token.current && setAi({ state: "done", value: r }))
      .catch((e: Error) => t === token.current && setAi({ state: "error", message: e.message }));
  }, [file]);

  useEffect(() => {
    const t = ++token.current;
    const live = () => t === token.current;
    setSha(null);
    setMetadata(pending);
    setEla(pending);
    setAi({ state: "idle" });

    void (async () => {
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (!live()) return;
      sha256Blob(file).then((h) => live() && setSha(h));
      try {
        const md = await analyzeMetadata(bytes, file.type);
        if (live()) setMetadata({ state: "done", value: md });
      } catch (e) {
        if (live()) setMetadata({ state: "error", message: (e as Error).message });
      }
    })();

    runEla(file)
      .then((r) => live() && setEla({ state: "done", value: r }))
      .catch((e: Error) => live() && setEla({ state: "error", message: `This browser couldn't decode the image (${e.message}).` }));

    if (localAi.previouslyDownloaded()) runAi();
  }, [file, runAi]);

  const trust = useMemo(() => {
    const md = metadata.state === "done" ? metadata.value : null;
    return computeTrustScore({
      receipt: receipt ? { verdict: receipt.verdict, liveCapture: receipt.receipt.payload.liveCapture } : null,
      metadata: md && {
        stripped: md.stripped,
        hasCameraInfo: Boolean(md.make || md.model),
        aiMarkers: md.markers.filter((m) => m.kind === "ai").map((m) => m.label),
        editorMarkers: md.markers.filter((m) => m.kind === "editor").map((m) => m.label),
        hasC2pa: md.hasC2pa,
        modifiedAfterMinutes: md.modifiedAfterMinutes,
      },
      ela: ela.state === "done" ? { anomaly: ela.value.stats.anomaly, hotFraction: ela.value.stats.hotFraction } : null,
      ai: ai.state === "done" ? { probabilityAi: ai.value.probabilityAi } : null,
    });
  }, [receipt, metadata, ela, ai]);

  // keep the status subscription so progress re-renders consumers
  void aiStatus;

  return { sha256, metadata, ela, ai, trust, runAi };
}
