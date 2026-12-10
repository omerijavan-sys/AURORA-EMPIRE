"use client";

import { ChevronDown, Download, FileJson, Fingerprint, KeyRound, ShieldCheck, Smartphone, Timer } from "lucide-react";
import { useState } from "react";
import { PublishButton } from "@/components/share/PublishButton";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { CopyButton } from "@/components/ui/CopyButton";
import type { ProofReceipt } from "@/lib/crypto";
import { downloadReceipt } from "@/lib/download";
import { formatBytes, formatTimestamp } from "@/lib/format";

function Row({ icon: Icon, label, value, copy, mono = true }: { icon: typeof Timer; label: string; value: string; copy?: string; mono?: boolean }) {
  return (
    <div className="flex items-start gap-3 border-t border-white/5 py-3 first:border-t-0">
      <Icon className="mt-0.5 size-4 shrink-0 text-white/35" />
      <div className="min-w-0 flex-1">
        <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-white/40">{label}</p>
        <p className={`mt-1 break-all text-[13px] leading-snug text-white/85 ${mono ? "font-mono" : ""}`}>{value}</p>
      </div>
      {copy && <CopyButton value={copy} label="Copy" />}
    </div>
  );
}

export function LiveBadges({ receipt }: { receipt: ProofReceipt }) {
  return (
    <div className="flex flex-wrap gap-2">
      <Badge tone="verified" icon={ShieldCheck}>ECDSA P-256 signed</Badge>
      {receipt.payload.liveCapture ? (
        <Badge tone="hardware" icon={Smartphone}>Live capture · device-signed</Badge>
      ) : (
        <Badge tone="neutral" icon={FileJson}>Imported file</Badge>
      )}
    </div>
  );
}

/** The "Cryptographic Receipt": every signed field, with the exact bytes a verifier needs. */
export function ReceiptCard({ receipt, onDownloadMedia, shareImage }: { receipt: ProofReceipt; onDownloadMedia?: () => void; shareImage?: Blob | string }) {
  const [showRaw, setShowRaw] = useState(false);
  const p = receipt.payload;
  const json = JSON.stringify(receipt, null, 2);

  return (
    <article className="glass-panel glow-verified animate-rise overflow-hidden rounded-3xl">
      <div className="relative border-b border-white/10 bg-gradient-to-br from-emerald/15 via-cyan/5 to-transparent p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-white/45">Cryptographic receipt</p>
            <div className="mt-1.5 flex items-center gap-2">
              <h2 className="font-mono text-xl font-semibold tracking-tight text-verified sm:text-2xl">{p.proofId}</h2>
              <CopyButton value={p.proofId} label="Copy ID" />
            </div>
          </div>
          <LiveBadges receipt={receipt} />
        </div>
      </div>

      <div className="px-5 py-2">
        <Row icon={Fingerprint} label="SHA-256 of media" value={p.sha256} copy={p.sha256} />
        <Row icon={Timer} label="Captured at (ms precision)" value={`${formatTimestamp(p.capturedAtMs)} · ${p.capturedAt}`} />
        <Row icon={FileJson} label="Media" value={`${p.fileName} · ${p.mimeType} · ${formatBytes(p.size)}`} mono={false} />
        <Row icon={Smartphone} label="Device" value={`${p.device.platform} · ${p.device.timeZone} · ${p.device.userAgent}`} mono={false} />
        <Row icon={KeyRound} label="Signing key fingerprint (SHA-256 of public JWK)" value={p.keyFingerprint} copy={p.keyFingerprint} />
        <Row icon={ShieldCheck} label="ES256 signature" value={receipt.signature.value} />
      </div>

      <div className="border-t border-white/10 p-5">
        <div className="flex flex-wrap gap-2">
          <PublishButton receipt={receipt} image={shareImage} />
          {onDownloadMedia && (
            <Button variant="glass" onClick={onDownloadMedia}>
              <Download className="size-4" /> Save media
            </Button>
          )}
          <Button variant="primary" onClick={() => downloadReceipt(receipt)}>
            <FileJson className="size-4" /> Save receipt
          </Button>
          <CopyButton value={json} label="Copy receipt JSON" className="px-4 py-2.5 text-sm" />
        </div>
        <p className="mt-3 text-xs leading-relaxed text-white/40">
          Keep the media file and its receipt together, or publish the proof to get a public certificate link. Anyone can check the
          original file against it. The private key never left this browser and has already been discarded.
        </p>
        <button
          onClick={() => setShowRaw((v) => !v)}
          className="mt-3 flex items-center gap-1 text-xs font-medium text-white/50 hover:text-white"
          aria-expanded={showRaw}
        >
          <ChevronDown className={`size-4 transition ${showRaw ? "rotate-180" : ""}`} /> Raw receipt with public key (JWK)
        </button>
        {showRaw && (
          <pre className="mt-2 max-h-72 overflow-auto rounded-2xl border border-white/10 bg-black/50 p-4 font-mono text-[11px] leading-relaxed text-cyan/90">
            {json}
          </pre>
        )}
      </div>
    </article>
  );
}
