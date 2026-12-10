"use client";

import { Camera, CircleCheck, Download, FileSearch, MapPin, ShieldX, Stamp, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { CopyButton } from "@/components/ui/CopyButton";
import type { VerificationResult } from "@/lib/crypto";
import type { MetadataReport } from "@/lib/forensics/metadata";
import { downloadReceipt } from "@/lib/download";
import { formatTimestamp } from "@/lib/format";
import { LayerCard } from "./LayerCard";
import type { Step } from "./useForensics";

function Fact({ label, value, flag }: { label: string; value?: string; flag?: "warn" | "bad" | "ok" }) {
  const color = flag === "bad" ? "text-crimson" : flag === "warn" ? "text-gold" : flag === "ok" ? "text-emerald" : "text-white/85";
  return (
    <div className="rounded-2xl border border-white/5 bg-black/30 px-3 py-2.5">
      <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-white/40">{label}</p>
      <p className={`mt-0.5 break-words text-[13px] ${value ? color : "text-white/30"}`}>{value ?? "Not present"}</p>
    </div>
  );
}

export function MetadataLayer({
  step,
  receipt,
  sha256,
  onSeal,
}: {
  step: Step<MetadataReport>;
  receipt: VerificationResult | null;
  sha256: string | null;
  onSeal: () => void;
}) {
  const [showAll, setShowAll] = useState(false);
  const md = step.state === "done" ? step.value : null;
  const ai = md?.markers.filter((m) => m.kind === "ai") ?? [];
  const editors = md?.markers.filter((m) => m.kind === "editor") ?? [];

  let status = "Reading…";
  let tone: "ok" | "warn" | "bad" | "neutral" | "busy" = "busy";
  if (receipt?.verdict === "authentic") [status, tone] = ["Receipt valid", "ok"];
  else if (receipt) [status, tone] = ["Receipt fails", "bad"];
  else if (step.state === "error") [status, tone] = ["Unreadable", "neutral"];
  else if (md) {
    if (ai.length) [status, tone] = ["AI markers found", "bad"];
    else if (editors.length) [status, tone] = ["Editing software", "warn"];
    else if (md.stripped) [status, tone] = ["Metadata stripped", "warn"];
    else [status, tone] = ["Camera metadata", "ok"];
  }

  return (
    <LayerCard index={1} icon={FileSearch} title="Cryptographic & metadata audit" subtitle="VeriPulse receipt, EXIF, XMP, IPTC, C2PA" status={status} tone={tone} defaultOpen>
      <div className="space-y-5">
        {/* receipt */}
        <div className={`rounded-2xl border p-4 ${receipt?.verdict === "authentic" ? "border-emerald/30 bg-emerald/5" : receipt ? "border-crimson/30 bg-crimson/5" : "border-white/10 bg-white/[0.03]"}`}>
          {receipt ? (
            <div className="flex items-start gap-3">
              {receipt.verdict === "authentic" ? <CircleCheck className="mt-0.5 size-5 text-emerald" /> : <ShieldX className="mt-0.5 size-5 text-crimson" />}
              <div className="min-w-0 text-sm">
                <p className="font-semibold">
                  {receipt.verdict === "authentic"
                    ? `Matches VeriPulse proof ${receipt.receipt.payload.proofId}`
                    : receipt.verdict === "tampered"
                      ? `Proof ${receipt.receipt.payload.proofId} exists, but this file's bytes have changed since it was signed`
                      : "The receipt's signature is invalid: it was edited after signing"}
                </p>
                <p className="mt-1 text-white/50">
                  Signed {formatTimestamp(receipt.receipt.payload.capturedAtMs)} · ECDSA {receipt.signatureValid ? "valid" : "invalid"} · SHA-256{" "}
                  {receipt.hashMatch ? "matches" : "differs"}
                  {!receipt.receipt.payload.liveCapture && " · sealed file, not a live capture"}
                </p>
                <button onClick={() => downloadReceipt(receipt.receipt)} className="mt-2 inline-flex items-center gap-1.5 text-xs font-medium text-white/60 hover:text-white">
                  <Download className="size-3.5" /> Download receipt
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-3">
              <p className="min-w-0 flex-1 text-sm text-white/60">
                No VeriPulse receipt was dropped and this exact file isn&apos;t in My Vault or on the public ledger, so the checks below are heuristics.
              </p>
              <Button variant="gold" className="text-xs" onClick={onSeal}>
                <Stamp className="size-3.5" /> Seal this file
              </Button>
            </div>
          )}
          {sha256 && (
            <div className="mt-3 flex items-center gap-2 border-t border-white/5 pt-3">
              <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-white/40">SHA-256</span>
              <span className="min-w-0 flex-1 truncate font-mono text-[11px] text-cyan/80">{sha256}</span>
              <CopyButton value={sha256} />
            </div>
          )}
        </div>

        {step.state === "error" && <p className="text-sm text-white/50">Couldn&apos;t read metadata: {step.message}</p>}
        {step.state === "pending" && <p className="text-sm text-white/50">Parsing metadata…</p>}

        {md && (
          <>
            {(ai.length > 0 || editors.length > 0 || md.stripped || md.hasC2pa) && (
              <ul className="space-y-2">
                {ai.map((m) => (
                  <li key={m.label} className="flex gap-3 rounded-2xl border border-crimson/30 bg-crimson/10 p-3 text-sm">
                    <ShieldX className="mt-0.5 size-4 shrink-0 text-crimson" />
                    <span className="min-w-0">
                      <b className="text-crimson">{m.label}</b>
                      <span className="mt-0.5 block truncate font-mono text-[11px] text-white/45">…{m.evidence}…</span>
                    </span>
                  </li>
                ))}
                {editors.map((m) => (
                  <li key={m.label} className="flex gap-3 rounded-2xl border border-gold/30 bg-gold/10 p-3 text-sm">
                    <TriangleAlert className="mt-0.5 size-4 shrink-0 text-gold" />
                    <span className="min-w-0">
                      <b className="text-gold">Edited with {m.label}</b>
                      <span className="mt-0.5 block truncate font-mono text-[11px] text-white/45">…{m.evidence}…</span>
                    </span>
                  </li>
                ))}
                {md.stripped && (
                  <li className="flex gap-3 rounded-2xl border border-gold/25 bg-gold/5 p-3 text-sm text-white/70">
                    <TriangleAlert className="mt-0.5 size-4 shrink-0 text-gold" />
                    No camera make, model or capture time. Social apps strip these on upload, and screenshots and AI images never have
                    them, so this is a weak signal on its own.
                  </li>
                )}
                {md.hasC2pa && (
                  <li className="flex gap-3 rounded-2xl border border-cyan/25 bg-cyan/5 p-3 text-sm text-white/70">
                    <CircleCheck className="mt-0.5 size-4 shrink-0 text-cyan" />
                    C2PA Content Credentials are embedded. They record who made or edited the image; inspect them with a C2PA viewer to
                    see the signer. VeriPulse detects them but doesn&apos;t validate their certificates yet.
                  </li>
                )}
              </ul>
            )}

            <div className="flex flex-wrap gap-2">
              <Badge tone={md.hasExif ? "verified" : "neutral"}>EXIF {md.hasExif ? "present" : "none"}</Badge>
              <Badge tone={md.hasXmp ? "verified" : "neutral"}>XMP {md.hasXmp ? "present" : "none"}</Badge>
              <Badge tone={md.hasIptc ? "verified" : "neutral"}>IPTC {md.hasIptc ? "present" : "none"}</Badge>
              <Badge tone={md.hasC2pa ? "verified" : "neutral"}>C2PA {md.hasC2pa ? "found" : "none"}</Badge>
              <Badge tone={md.hasGps ? "hardware" : "neutral"} icon={MapPin}>
                GPS {md.hasGps ? "present" : "none"}
              </Badge>
            </div>

            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              <Fact label="Camera" value={(md.make && md.model?.toLowerCase().startsWith(md.make.toLowerCase()) ? md.model : [md.make, md.model].filter(Boolean).join(" ")) || undefined} flag={md.make || md.model ? "ok" : undefined} />
              <Fact label="Lens" value={md.lens} />
              <Fact label="Software" value={md.software ?? md.creatorTool} flag={editors.length || ai.length ? "warn" : undefined} />
              <Fact label="Captured (original)" value={md.originalDate} />
              <Fact
                label="Last modified"
                value={md.modifyDate ? `${md.modifyDate}${md.modifiedAfterMinutes && md.modifiedAfterMinutes > 1 ? ` (+${md.modifiedAfterMinutes} min)` : ""}` : undefined}
                flag={md.modifiedAfterMinutes && md.modifiedAfterMinutes > 1 ? "warn" : undefined}
              />
              <Fact label="GPS" value={md.gps ? `${md.gps.latitude.toFixed(5)}, ${md.gps.longitude.toFixed(5)}` : undefined} />
              <Fact label="Format" value={`${md.format}${md.width && md.height ? ` · ${md.width}×${md.height}` : ""}`} />
            </div>

            {md.tags.length > 0 && (
              <div>
                <button onClick={() => setShowAll((v) => !v)} className="flex items-center gap-1.5 text-xs font-medium text-white/55 hover:text-white">
                  <Camera className="size-3.5" /> {showAll ? "Hide" : "Show"} all {md.tags.length} tags
                </button>
                {showAll && (
                  <div className="mt-2 max-h-80 overflow-auto rounded-2xl border border-white/10 bg-black/40">
                    <table className="w-full text-left text-[12px]">
                      <tbody>
                        {md.tags.map((t, i) => (
                          <tr key={i} className="border-t border-white/5 first:border-t-0">
                            <td className="whitespace-nowrap px-3 py-1.5 font-mono text-[10px] text-white/35">{t.group}</td>
                            <td className="whitespace-nowrap px-3 py-1.5 text-white/60">{t.name}</td>
                            <td className="break-all px-3 py-1.5 font-mono text-white/80">{t.value}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </LayerCard>
  );
}
