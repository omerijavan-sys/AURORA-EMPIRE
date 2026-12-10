"use client";

import { Archive, Camera, Check, ChevronDown, Download, FileText, Globe, Mic, Search, Smartphone, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { ReceiptCard } from "@/components/receipt/ReceiptCard";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { SectionTitle } from "@/components/ui/Panel";
import type { ProofKind } from "@/lib/crypto";
import { copyText, downloadBlob, downloadReceipt } from "@/lib/download";
import { formatBytes, formatTimestamp, shortHash } from "@/lib/format";
import { reports as reportStore, useReports } from "@/lib/forensics/reports";
import { useVault, vault, type VaultEntry } from "@/lib/vault";
import { ReportRow } from "./ReportRow";

const KIND_ICON: Record<ProofKind, typeof Camera> = { photo: Camera, voice: Mic, file: FileText };
type Filter = "all" | ProofKind | "reports";

export function VaultPanel({ onCapture }: { onCapture: () => void }) {
  const entries = useVault();
  const savedReports = useReports();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [confirmClear, setConfirmClear] = useState(false);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (filter === "reports") return [];
    return entries.filter((e) => {
      const p = e.receipt.payload;
      if (filter !== "all" && p.kind !== filter) return false;
      return !q || p.proofId.toLowerCase().includes(q) || p.sha256.includes(q) || p.fileName.toLowerCase().includes(q);
    });
  }, [entries, query, filter]);

  const shownReports = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (filter !== "all" && filter !== "reports") return [];
    return savedReports.filter(
      (r) => !q || r.reportId.toLowerCase().includes(q) || r.file.sha256.includes(q) || r.file.name.toLowerCase().includes(q),
    );
  }, [savedReports, query, filter]);

  const exportAll = () =>
    downloadBlob(
      new Blob(
        [JSON.stringify({ receipts: entries.map((e) => e.receipt), forensicReports: savedReports.map((r) => ({ ...r, thumbnail: undefined })) }, null, 2)],
        { type: "application/json" },
      ),
      `veripulse-vault-${new Date().toISOString().slice(0, 10)}.json`,
    );

  return (
    <section>
      <SectionTitle eyebrow="Stored only in this browser" title="My Vault">
        Signed proofs and saved forensic reports live here in local storage, with a small preview for images. Your media files are never
        stored or uploaded, so keep the originals.
      </SectionTitle>

      {entries.length === 0 && savedReports.length === 0 ? (
        <div className="glass-panel grid place-items-center rounded-3xl px-6 py-16 text-center">
          <span className="grid size-16 place-items-center rounded-3xl border border-white/10 bg-white/5">
            <Archive className="size-8 text-white/40" />
          </span>
          <p className="mt-4 text-base font-semibold">Your vault is empty</p>
          <p className="mt-1 max-w-sm text-sm text-white/45">Capture a photo or voice note and its signed proof will appear here.</p>
          <Button variant="primary" className="mt-5" onClick={onCapture}>
            <Camera className="size-4" /> Start capturing
          </Button>
        </div>
      ) : (
        <>
          <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center">
            <label className="glass flex flex-1 items-center gap-2 rounded-full px-4 py-2.5">
              <Search className="size-4 text-white/40" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search Proof ID, report ID, hash or file name"
                className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-white/30"
              />
            </label>
            <div className="flex gap-1 rounded-full border border-white/10 bg-white/5 p-1">
              {(["all", "photo", "voice", "file", "reports"] as const).map((f) => (
                <button
                  key={f}
                  onClick={() => setFilter(f)}
                  className={`rounded-full px-3 py-1.5 text-xs font-medium capitalize transition ${filter === f ? "bg-white/12 text-white" : "text-white/50 hover:text-white"}`}
                >
                  {f}
                </button>
              ))}
            </div>
          </div>

          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 text-xs text-white/45">
            <span>
              {shown.length} of {entries.length} proof{entries.length === 1 ? "" : "s"} · {shownReports.length} of {savedReports.length} forensic report
              {savedReports.length === 1 ? "" : "s"}
            </span>
            <div className="flex gap-2">
              <Button className="!py-1.5 text-xs" onClick={exportAll}>
                <Download className="size-3.5" /> Export all
              </Button>
              {confirmClear ? (
                <>
                  <Button variant="danger" className="!py-1.5 text-xs" onClick={() => (vault.clear(), reportStore.clear(), setConfirmClear(false))}>
                    Delete all {entries.length + savedReports.length}
                  </Button>
                  <Button className="!py-1.5 text-xs" onClick={() => setConfirmClear(false)}>
                    Cancel
                  </Button>
                </>
              ) : (
                <Button variant="danger" className="!py-1.5 text-xs" onClick={() => setConfirmClear(true)}>
                  <Trash2 className="size-3.5" /> Clear vault
                </Button>
              )}
            </div>
          </div>

          {shown.length > 0 && (
            <ul className="grid gap-3">
              {shown.map((e) => (
                <ProofRow key={e.receipt.payload.proofId} entry={e} />
              ))}
            </ul>
          )}
          {shownReports.length > 0 && (
            <>
              <p className="mb-3 mt-8 text-[11px] font-semibold uppercase tracking-[0.18em] text-white/40">Forensic reports</p>
              <ul className="grid gap-3">
                {shownReports.map((r) => (
                  <ReportRow key={r.reportId} report={r} />
                ))}
              </ul>
            </>
          )}
        </>
      )}
    </section>
  );
}

function ProofRow({ entry }: { entry: VaultEntry }) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const p = entry.receipt.payload;
  const Icon = KIND_ICON[p.kind];

  const copyId = async () => {
    if (await copyText(p.proofId)) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1400);
    }
  };

  return (
    <li className="glass-panel overflow-hidden rounded-3xl">
      <div className="flex items-center gap-4 p-4">
        <div className="grid size-16 shrink-0 place-items-center overflow-hidden rounded-2xl border border-white/10 bg-black/50">
          {entry.thumbnail ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={entry.thumbnail} alt="" className="size-full object-cover" />
          ) : (
            <Icon className="size-6 text-white/50" />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <button
            onClick={() => void copyId()}
            className="group flex items-center gap-2 font-mono text-[15px] font-semibold tracking-tight"
            title="Copy Proof ID"
          >
            <span className="text-verified">{p.proofId}</span>
            {copied ? (
              <span className="flex items-center gap-1 text-[11px] font-sans font-medium text-emerald">
                <Check className="size-3.5" /> Copied
              </span>
            ) : (
              <span className="text-[11px] font-sans font-medium text-white/35 opacity-0 transition group-hover:opacity-100">Copy</span>
            )}
          </button>
          <p className="mt-0.5 truncate text-xs text-white/50">
            {formatTimestamp(p.capturedAtMs)} · {formatBytes(p.size)}
          </p>
          <p className="mt-0.5 truncate font-mono text-[11px] text-white/35">sha256 {shortHash(p.sha256, 16, 8)}</p>
        </div>
        <div className="hidden shrink-0 items-center gap-2 sm:flex">
          {entry.published && (
            <a href={entry.published.url} target="_blank" rel="noreferrer" title="Open public certificate">
              <Badge tone="verified" icon={Globe}>Published</Badge>
            </a>
          )}
          {p.liveCapture ? <Badge tone="hardware" icon={Smartphone}>Live · signed</Badge> : <Badge>Imported</Badge>}
        </div>
        <button
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-label="Show receipt"
          className="grid size-9 shrink-0 place-items-center rounded-full border border-white/10 bg-white/5 text-white/60 hover:text-white"
        >
          <ChevronDown className={`size-4 transition ${open ? "rotate-180" : ""}`} />
        </button>
      </div>
      {open && (
        <div className="space-y-3 border-t border-white/10 p-4">
          <ReceiptCard receipt={entry.receipt} />
          <div className="flex flex-wrap gap-2">
            <Button className="text-xs" onClick={() => downloadReceipt(entry.receipt)}>
              <Download className="size-3.5" /> Receipt
            </Button>
            {confirm ? (
              <Button variant="danger" className="text-xs" onClick={() => vault.remove(p.proofId)}>
                Confirm delete
              </Button>
            ) : (
              <Button variant="danger" className="text-xs" onClick={() => setConfirm(true)}>
                <Trash2 className="size-3.5" /> Delete proof
              </Button>
            )}
          </div>
        </div>
      )}
    </li>
  );
}
