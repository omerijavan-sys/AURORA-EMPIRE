// Combines the three layers into one 0–100 Authenticity Trust Score. Pure and deterministic.
//
// Only a valid VeriPulse receipt is proof. Everything else here is a weighted heuristic: metadata can be stripped
// or forged, ELA has false positives, and the AI model is a statistical guess. The breakdown says so.

import type { Verdict as ReceiptVerdict } from "../crypto/receipt.ts";

export type TrustVerdict = "crypto-verified" | "likely-organic" | "suspicious" | "high-risk";

export interface ScoreInput {
  receipt?: { verdict: ReceiptVerdict; liveCapture: boolean } | null;
  metadata?: {
    stripped: boolean;
    hasCameraInfo: boolean;
    aiMarkers: string[];
    editorMarkers: string[];
    hasC2pa: boolean;
    modifiedAfterMinutes?: number;
  } | null;
  ela?: { anomaly: number; hotFraction: number } | null;
  ai?: { probabilityAi: number } | null;
}

export interface ScoreFactor {
  layer: "Receipt" | "Metadata" | "ELA" | "AI model";
  label: string;
  /** Points added to (positive) or taken from (negative) the score. */
  points: number;
}

export interface TrustScore {
  score: number;
  verdict: TrustVerdict;
  factors: ScoreFactor[];
  /** Layers that produced no signal (not run, failed, or not applicable). */
  missing: string[];
}

const BASE = 80;

export function computeTrustScore(input: ScoreInput): TrustScore {
  const factors: ScoreFactor[] = [];
  const missing: string[] = [];
  const add = (layer: ScoreFactor["layer"], label: string, points: number) => factors.push({ layer, label, points });

  // A genuine receipt with matching bytes is cryptographic proof: nothing else can outrank it.
  // A genuine receipt from a live capture, with matching bytes, is cryptographic proof: nothing else outranks it.
  if (input.receipt?.verdict === "authentic" && input.receipt.liveCapture) {
    add("Receipt", "Valid VeriPulse receipt from a live capture", 100 - BASE);
    return { score: 100, verdict: "crypto-verified", factors, missing };
  }
  // A sealed (imported) file only proves it hasn't changed since sealing, not where it came from.
  if (input.receipt?.verdict === "authentic") add("Receipt", "Unchanged since it was sealed (sealing doesn't prove origin)", 5);
  if (input.receipt?.verdict === "tampered") add("Receipt", "Receipt exists but the file's bytes changed since signing", -70);
  if (input.receipt?.verdict === "forged-receipt") add("Receipt", "Receipt signature is invalid (receipt was edited)", -60);

  const md = input.metadata;
  if (md) {
    if (md.aiMarkers.length) add("Metadata", `AI generator marker: ${md.aiMarkers.join(", ")}`, -55);
    if (md.editorMarkers.length) add("Metadata", `Edited with ${md.editorMarkers.join(", ")}`, -15);
    if (md.stripped) add("Metadata", "No camera metadata (stripped, screenshot or re-uploaded)", -10);
    else if (md.hasCameraInfo) add("Metadata", "Camera make/model and capture time present", 8);
    if (md.modifiedAfterMinutes !== undefined && md.modifiedAfterMinutes > 1) add("Metadata", "File modified after it was captured", -6);
    if (md.hasC2pa && !md.aiMarkers.length) add("Metadata", "Carries C2PA Content Credentials (inspect them to see who signed)", 4);
  } else missing.push("Metadata");

  if (input.ela) {
    const pts = -Math.round(input.ela.anomaly * 25);
    if (pts < 0) add("ELA", `Localized compression anomalies in ${(input.ela.hotFraction * 100).toFixed(1)}% of the image`, pts);
    else add("ELA", "Compression error is even across the image", 4);
  } else missing.push("ELA");

  if (input.ai) {
    const p = input.ai.probabilityAi;
    // Centered on 0.5: confident "real" adds a little, confident "AI" takes a lot.
    const pts = p >= 0.5 ? -Math.round((p - 0.5) * 2 * 45) : Math.round((0.5 - p) * 2 * 10);
    add("AI model", `Local model rates it ${(p * 100).toFixed(0)}% likely AI-generated`, pts);
  } else missing.push("AI model");

  const score = Math.max(0, Math.min(99, BASE + factors.reduce((s, f) => s + f.points, 0)));

  const strongAi = (md?.aiMarkers.length ?? 0) > 0 || (input.ai?.probabilityAi ?? 0) >= 0.85;
  const receiptBroken = input.receipt?.verdict === "tampered" || input.receipt?.verdict === "forged-receipt";
  let verdict: TrustVerdict;
  if (strongAi || receiptBroken || score < 40) verdict = "high-risk";
  else if (score < 70) verdict = "suspicious";
  else verdict = "likely-organic";

  return { score, verdict, factors, missing };
}
