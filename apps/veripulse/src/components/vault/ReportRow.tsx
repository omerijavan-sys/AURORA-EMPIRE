"use client";

import { Check, Download, ScanSearch, Trash2 } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { copyText, downloadBlob } from "@/lib/download";
import { reports, type ForensicReport } from "@/lib/forensics/reports";
import type { TrustVerdict } from "@/lib/forensics/score";
import { formatBytes, formatTimestamp, shortHash } from "@/lib/format";

export const VERDICT_STYLE: Record<TrustVerdict, { label: string; cls: string }> = {
  "crypto-verified": { label: "Cryptographically verified", cls: "border-gold/40 bg-gold/10 text-gold" },
  "likely-organic": { label: "Likely organic", cls: "border-cyan/40 bg-cyan/10 text-cyan" },
  suspicious: { label: "Suspicious edits", cls: "border-gold/40 bg-gold/10 text-gold" },
  "high-risk": { label: "High AI / manipulation risk", cls: "border-crimson/45 bg-crimson/10 text-crimson" },
};

export function ReportRow({ report }: { report: ForensicReport }) {
  const [copied, setCopied] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const v = VERDICT_STYLE[report.verdict];

  return (
    <li className="glass-panel flex flex-wrap items-center gap-4 rounded-3xl p-4">
      <div className="grid size-16 shrink-0 place-items-center overflow-hidden rounded-2xl border border-white/10 bg-black/50">
        {report.thumbnail ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={report.thumbnail} alt="" className="size-full object-cover" />
        ) : (
          <ScanSearch className="size-6 text-white/50" />
        )}
      </div>
      <div className="min-w-0 flex-1">
        <button
          onClick={async () => {
            if (await copyText(report.reportId)) {
              setCopied(true);
              setTimeout(() => setCopied(false), 1400);
            }
          }}
          className="group flex items-center gap-2 font-mono text-[15px] font-semibold tracking-tight"
          title="Copy report ID"
        >
          <span className="text-white">{report.reportId}</span>
          {copied ? (
            <span className="flex items-center gap-1 font-sans text-[11px] font-medium text-emerald">
              <Check className="size-3.5" /> Copied
            </span>
          ) : (
            <span className="font-sans text-[11px] font-medium text-white/35 opacity-0 transition group-hover:opacity-100">Copy</span>
          )}
        </button>
        <p className="mt-0.5 truncate text-xs text-white/50">
          {report.file.name} · {formatBytes(report.file.size)} · {formatTimestamp(report.createdAt)}
        </p>
        <p className="mt-0.5 truncate font-mono text-[11px] text-white/35">sha256 {shortHash(report.file.sha256, 16, 8)}</p>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <span className="font-mono text-xl font-semibold tabular-nums">{report.score}%</span>
        <span className={`rounded-full border px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider ${v.cls}`}>{v.label}</span>
      </div>
      <div className="flex w-full flex-wrap gap-2 sm:w-auto">
        <Button
          className="!py-1.5 text-xs"
          onClick={() =>
            downloadBlob(
              new Blob([JSON.stringify({ ...report, thumbnail: undefined }, null, 2)], { type: "application/json" }),
              `${report.reportId}.forensic-report.json`,
            )
          }
        >
          <Download className="size-3.5" /> Report
        </Button>
        {confirm ? (
          <Button variant="danger" className="!py-1.5 text-xs" onClick={() => reports.remove(report.reportId)}>
            Confirm delete
          </Button>
        ) : (
          <Button variant="danger" className="!py-1.5 text-xs" onClick={() => setConfirm(true)} aria-label="Delete report">
            <Trash2 className="size-3.5" />
          </Button>
        )}
      </div>
    </li>
  );
}
