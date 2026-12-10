"use client";

import { useEffect, useState } from "react";
import type { VerificationResult } from "@/lib/crypto";
import { AI_MODEL_ID } from "@/lib/forensics/ai-protocol";
import { newReportId, reports, type ForensicReport } from "@/lib/forensics/reports";
import { makeThumbnail } from "@/lib/thumbnail";
import { AiLayer } from "./AiLayer";
import { ElaLayer } from "./ElaLayer";
import { MetadataLayer } from "./MetadataLayer";
import { TrustScoreCard } from "./TrustScoreCard";
import { useForensics, type ForensicsState } from "./useForensics";

export function useForensicReport(file: File, receipt: VerificationResult | null) {
  const f = useForensics(file, receipt);
  const [saved, setSaved] = useState<string | null>(null);
  useEffect(() => setSaved(null), [file, receipt]);

  const running = [
    f.metadata.state === "pending" && "metadata",
    f.ela.state === "pending" && "ELA",
    f.ai.state === "pending" && "AI model",
  ].filter(Boolean) as string[];

  const save = async () => {
    if (!f.sha256) return;
    const report = buildReport(file, f, receipt, await makeThumbnail(file));
    reports.add(report);
    setSaved(report.reportId);
  };

  return { f, running, saved, save };
}

function buildReport(file: File, f: ForensicsState, receipt: VerificationResult | null, thumbnail?: string): ForensicReport {
  const md = f.metadata.state === "done" ? f.metadata.value : null;
  const ela = f.ela.state === "done" ? f.ela.value : null;
  const ai = f.ai.state === "done" ? f.ai.value : null;
  return {
    reportId: newReportId(),
    createdAt: Date.now(),
    file: { name: file.name, size: file.size, type: file.type, sha256: f.sha256! },
    score: f.trust.score,
    verdict: f.trust.verdict,
    factors: f.trust.factors,
    missing: f.trust.missing,
    metadata: md && {
      make: md.make,
      model: md.model,
      software: md.software ?? md.creatorTool,
      originalDate: md.originalDate,
      modifyDate: md.modifyDate,
      hasGps: md.hasGps,
      hasC2pa: md.hasC2pa,
      stripped: md.stripped,
      markers: md.markers.map((m) => ({ kind: m.kind, label: m.label })),
    },
    ela: ela && { quality: ela.quality, meanError: ela.stats.meanError, hotFraction: ela.stats.hotFraction, anomaly: ela.stats.anomaly },
    ai: ai && { model: AI_MODEL_ID, probabilityAi: ai.probabilityAi, device: ai.device },
    receipt: receipt && { proofId: receipt.receipt.payload.proofId, verdict: receipt.verdict },
    thumbnail,
  };
}

export function ForensicSummary({ report }: { report: ReturnType<typeof useForensicReport> }) {
  return <TrustScoreCard trust={report.f.trust} running={report.running} onSave={() => void report.save()} saved={report.saved} />;
}

export function ForensicLayers({
  report,
  src,
  receipt,
  onSeal,
}: {
  report: ReturnType<typeof useForensicReport>;
  src: string;
  receipt: VerificationResult | null;
  onSeal: () => void;
}) {
  const { f } = report;
  return (
    <div className="space-y-4">
      <MetadataLayer step={f.metadata} receipt={receipt} sha256={f.sha256} onSeal={onSeal} />
      <ElaLayer step={f.ela} src={src} />
      <AiLayer step={f.ai} onRun={f.runAi} />
    </div>
  );
}
