"use client";

import { CircleCheck, FileQuestion, ShieldAlert, ShieldX, Smartphone } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { CopyButton } from "@/components/ui/CopyButton";
import type { VerificationResult } from "@/lib/crypto";
import { formatBytes, formatTimestamp } from "@/lib/format";

/** Highlights the characters where two hex hashes differ. */
function HashDiff({ label, value, other, tone }: { label: string; value: string; other: string; tone: "ok" | "bad" }) {
  return (
    <div>
      <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-white/40">{label}</p>
      <p className="mt-1 break-all font-mono text-[12px] leading-relaxed">
        {value.split("").map((c, i) => (
          <span key={i} className={c === other[i] ? "text-white/60" : tone === "bad" ? "rounded-sm bg-crimson/25 text-crimson" : "text-emerald"}>
            {c}
          </span>
        ))}
      </p>
    </div>
  );
}

function Check({ ok, label }: { ok: boolean; label: string }) {
  return (
    <li className="flex items-center gap-2 text-sm">
      {ok ? <CircleCheck className="size-4 text-emerald" /> : <ShieldX className="size-4 text-crimson" />}
      <span className={ok ? "text-white/80" : "text-crimson"}>{label}</span>
    </li>
  );
}

export function VerdictCard({ result, source }: { result: VerificationResult; source: string }) {
  const p = result.receipt.payload;
  const v = result.verdict;
  const ok = v === "authentic";

  const head = {
    authentic: { title: "VERIFIED AUTHENTIC", sub: "Every byte matches the signed fingerprint.", icon: CircleCheck, cls: "text-verified" },
    tampered: { title: "TAMPERED / HASH MISMATCH", sub: "This file is not the one that was signed. At least one byte was changed.", icon: ShieldAlert, cls: "text-crimson" },
    "forged-receipt": { title: "INVALID SIGNATURE", sub: "The receipt was edited or signed with a different key. It proves nothing.", icon: ShieldX, cls: "text-crimson" },
  }[v];
  const Icon = head.icon;

  return (
    <article className={`glass-panel animate-rise overflow-hidden rounded-3xl ${ok ? "glow-verified" : "glow-tampered"}`}>
      <div className={`p-6 ${ok ? "bg-gradient-to-br from-emerald/15 via-cyan/5 to-transparent" : "bg-gradient-to-br from-crimson/20 to-transparent"}`}>
        <div className="flex items-start gap-4">
          <span className={`grid size-14 shrink-0 place-items-center rounded-2xl border ${ok ? "border-emerald/40 bg-emerald/10" : "border-crimson/40 bg-crimson/10"}`}>
            <Icon className={`size-7 ${ok ? "text-emerald" : "text-crimson"}`} />
          </span>
          <div className="min-w-0">
            <h2 className={`text-xl font-bold tracking-tight sm:text-2xl ${head.cls}`}>{head.title}</h2>
            <p className="mt-1 text-sm text-white/60">{head.sub}</p>
          </div>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          <Badge tone="neutral">Receipt from {source}</Badge>
          {ok && p.liveCapture && <Badge tone="hardware" icon={Smartphone}>Live capture · device-signed</Badge>}
        </div>
      </div>

      <div className="space-y-5 border-t border-white/10 p-6">
        <ul className="grid gap-2 sm:grid-cols-2">
          <Check ok={result.signatureValid} label="ECDSA P-256 signature valid" />
          <Check ok={result.keyBound} label="Public key matches signed fingerprint" />
          <Check ok={result.hashMatch} label="SHA-256 matches signed hash" />
          <Check ok={result.sizeMatch} label={`Size matches (${formatBytes(p.size)})`} />
        </ul>

        {!result.hashMatch ? (
          <div className="space-y-3 rounded-2xl border border-crimson/25 bg-crimson/5 p-4">
            <HashDiff label="Signed SHA-256 (receipt)" value={result.expectedSha256} other={result.computedSha256} tone="ok" />
            <HashDiff label="Computed SHA-256 (this file)" value={result.computedSha256} other={result.expectedSha256} tone="bad" />
          </div>
        ) : (
          <div className="rounded-2xl border border-white/10 bg-black/30 p-4">
            <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-white/40">SHA-256</p>
            <p className="mt-1 break-all font-mono text-[12px] text-emerald">{result.computedSha256}</p>
          </div>
        )}

        <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-[10px] font-semibold uppercase tracking-[0.16em] text-white/40">Proof ID</dt>
            <dd className="mt-1 flex items-center gap-2 font-mono">
              {p.proofId} <CopyButton value={p.proofId} />
            </dd>
          </div>
          <div>
            <dt className="text-[10px] font-semibold uppercase tracking-[0.16em] text-white/40">Signed at</dt>
            <dd className="mt-1 font-mono text-white/80">{formatTimestamp(p.capturedAtMs)}</dd>
          </div>
          <div className="sm:col-span-2">
            <dt className="text-[10px] font-semibold uppercase tracking-[0.16em] text-white/40">Signed device</dt>
            <dd className="mt-1 break-words text-white/65">
              {p.device.platform} · {p.device.timeZone} · {p.device.userAgent}
            </dd>
          </div>
        </dl>
        {!ok && v === "forged-receipt" && (
          <p className="text-xs text-white/45">Fields above come from a receipt that failed its signature check, so treat them as untrusted.</p>
        )}
      </div>
    </article>
  );
}

export function NoProofCard({ fileName, sha256, size, children }: { fileName: string; sha256: string; size: number; children?: React.ReactNode }) {
  return (
    <article className="glass-panel animate-rise rounded-3xl p-6">
      <div className="flex items-start gap-4">
        <span className="grid size-14 shrink-0 place-items-center rounded-2xl border border-white/10 bg-white/5">
          <FileQuestion className="size-7 text-white/60" />
        </span>
        <div className="min-w-0">
          <h2 className="text-xl font-bold tracking-tight">NO PROOF FOUND</h2>
          <p className="mt-1 text-sm text-white/55">
            No receipt was dropped and this exact file isn&apos;t in your vault. Add its .veripulse.json receipt, paste it below, or seal the
            file now.
          </p>
        </div>
      </div>
      <div className="mt-5 rounded-2xl border border-white/10 bg-black/30 p-4">
        <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-white/40">
          SHA-256 of {fileName} · {formatBytes(size)}
        </p>
        <div className="mt-1 flex items-start gap-2">
          <p className="min-w-0 flex-1 break-all font-mono text-[12px] text-cyan">{sha256}</p>
          <CopyButton value={sha256} />
        </div>
      </div>
      {children}
    </article>
  );
}
