"use client";

import { ClipboardPaste, FileCheck2, Loader2, RotateCcw, Search, Stamp, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ForensicLayers, ForensicSummary, useForensicReport } from "@/components/forensics/ForensicDashboard";
import { isImageFile } from "@/components/forensics/useForensics";
import { ReceiptCard } from "@/components/receipt/ReceiptCard";
import { Button } from "@/components/ui/Button";
import { SectionTitle } from "@/components/ui/Panel";
import { createProof, parseReceipt, sha256Blob, verifyFile, type ProofReceipt, type VerificationResult } from "@/lib/crypto";
import { readDeviceInfo } from "@/lib/device";
import { findProofByHash, proofToReceipt } from "@/lib/ledger";
import { formatBytes } from "@/lib/format";
import { makeThumbnail } from "@/lib/thumbnail";
import { vault } from "@/lib/vault";
import { Dropzone } from "./Dropzone";
import { NoProofCard, VerdictCard } from "./VerdictCard";

type Outcome =
  | { kind: "verified"; result: VerificationResult; source: string }
  | { kind: "unknown"; sha256: string }
  | { kind: "sealed"; receipt: ProofReceipt };

const MAX_RECEIPT_BYTES = 256 * 1024;

async function tryReadReceipt(file: File): Promise<ProofReceipt | null> {
  if (file.size > MAX_RECEIPT_BYTES || !(file.name.endsWith(".json") || file.type === "application/json")) return null;
  try {
    return parseReceipt(JSON.parse(await file.text()));
  } catch {
    return null;
  }
}

export function VerifyPanel() {
  const [media, setMedia] = useState<File | null>(null);
  const [receipt, setReceipt] = useState<{ value: ProofReceipt; source: string } | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [pasted, setPasted] = useState("");
  const [lookup, setLookup] = useState("");
  const runId = useRef(0);

  const onFiles = async (files: File[]) => {
    setNote(null);
    let nextMedia: File | null = null;
    for (const f of files) {
      const r = await tryReadReceipt(f);
      if (r) setReceipt({ value: r, source: `receipt file ${f.name}` });
      else nextMedia = f;
    }
    if (nextMedia) setMedia(nextMedia);
    else if (files.length && !files.some((f) => f.name.endsWith(".json"))) setNote("Couldn't read those files.");
  };

  const run = useCallback(async (file: File, r: { value: ProofReceipt; source: string } | null) => {
    const id = ++runId.current;
    const settle = (o: Outcome) => id === runId.current && setOutcome(o);
    setBusy(true);
    try {
      if (r) {
        settle({ kind: "verified", result: await verifyFile(file, r.value), source: r.source });
        return;
      }
      const sha256 = await sha256Blob(file);
      const match = vault.findByHash(sha256);
      if (match) {
        settle({ kind: "verified", result: await verifyFile(file, match.receipt), source: "My Vault" });
        return;
      }
      const published = await findProofByHash(sha256);
      settle(
        published
          ? {
              kind: "verified",
              result: await verifyFile(file, proofToReceipt(published.proof)),
              source: published.source === "cloud" ? `public ledger (${published.proof.id})` : `local ledger (${published.proof.id})`,
            }
          : { kind: "unknown", sha256 },
      );
    } catch (err) {
      if (id === runId.current) setNote(`Couldn't check the file: ${(err as Error).message}`);
    } finally {
      if (id === runId.current) setBusy(false);
    }
  }, []);

  useEffect(() => {
    if (media) void run(media, receipt);
    else {
      runId.current++;
      setOutcome(null);
      setBusy(false);
    }
  }, [media, receipt, run]);

  const applyPasted = () => {
    try {
      setReceipt({ value: parseReceipt(JSON.parse(pasted)), source: "pasted JSON" });
      setPasted("");
      setNote(null);
    } catch (err) {
      setNote(`That isn't a valid receipt: ${(err as Error).message}`);
    }
  };

  const applyLookup = () => {
    const hit = vault.findById(lookup);
    if (hit) {
      setReceipt({ value: hit.receipt, source: `My Vault (${hit.receipt.payload.proofId})` });
      setNote(null);
    } else setNote(`No proof ${lookup.trim().toUpperCase()} in this browser's vault.`);
  };

  const seal = async () => {
    if (!media) return;
    setBusy(true);
    try {
      const r = await createProof({ blob: media, kind: "file", fileName: media.name, device: readDeviceInfo() });
      vault.add(r, media.type.startsWith("image/") ? await makeThumbnail(media) : undefined);
      if (isImageFile(media)) setReceipt({ value: r, source: "sealed just now" });
      else setOutcome({ kind: "sealed", receipt: r });
    } catch (err) {
      setNote(`Signing failed: ${(err as Error).message}`);
    } finally {
      setBusy(false);
    }
  };

  const reset = () => {
    setMedia(null);
    setReceipt(null);
    setOutcome(null);
    setNote(null);
  };

  const image = media && isImageFile(media) ? media : null;
  const receiptResult = outcome?.kind === "verified" ? outcome.result : null;

  return (
    <section>
      <SectionTitle eyebrow="Forensic & AI manipulation analyzer" title="Verify media">
        Drop any file, with its VeriPulse receipt if it has one. Receipts are checked cryptographically: one changed byte fails. Images
        without a receipt, even ones saved from social media, get a three-layer forensic scan (metadata, Error Level Analysis and a
        local AI model) that runs entirely in your browser.
      </SectionTitle>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
        <div className="space-y-4">
          <Dropzone onFiles={(f) => void onFiles(f)} compact={Boolean(media)} />

          {(media || receipt) && (
            <div className="glass-panel space-y-2 rounded-3xl p-4">
              <Slot label="Media" value={media ? `${media.name} · ${formatBytes(media.size)}` : "Waiting for a file"} onClear={media ? () => setMedia(null) : undefined} />
              <Slot
                label="Receipt"
                value={receipt ? `${receipt.value.payload.proofId} · ${receipt.source}` : "None · will search My Vault and the public ledger"}
                onClear={receipt ? () => setReceipt(null) : undefined}
              />
              <Button onClick={reset} className="mt-1 w-full">
                <RotateCcw className="size-4" /> Start over
              </Button>
            </div>
          )}

          <div className="glass-panel space-y-3 rounded-3xl p-4">
            <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-white/40">Other ways to add a receipt</p>
            <div className="flex gap-2">
              <input
                value={lookup}
                onChange={(e) => setLookup(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && lookup.trim() && applyLookup()}
                placeholder="Proof ID, e.g. VP-7K2M-Q9XRT"
                className="min-w-0 flex-1 rounded-full border border-white/10 bg-black/40 px-4 py-2.5 font-mono text-sm outline-none placeholder:text-white/25 focus:border-cyan/50"
              />
              <Button onClick={applyLookup} disabled={!lookup.trim()} aria-label="Find proof in vault">
                <Search className="size-4" />
              </Button>
            </div>
            <textarea
              value={pasted}
              onChange={(e) => setPasted(e.target.value)}
              rows={3}
              placeholder='Paste receipt JSON ({"format":"veripulse-receipt", …})'
              className="w-full resize-y rounded-2xl border border-white/10 bg-black/40 p-3 font-mono text-xs outline-none placeholder:text-white/25 focus:border-cyan/50"
            />
            <Button onClick={applyPasted} disabled={!pasted.trim()} className="w-full">
              <ClipboardPaste className="size-4" /> Use pasted receipt
            </Button>
          </div>
          {note && <p className="rounded-2xl border border-crimson/30 bg-crimson/10 px-4 py-3 text-sm text-crimson">{note}</p>}
        </div>

        {image ? (
          <ImageForensics key={`${image.name}:${image.size}:${image.lastModified}`} file={image} receipt={busy ? null : receiptResult} onSeal={() => void seal()} />
        ) : (
        <div>
          {busy && (
            <div className="glass-panel flex items-center gap-3 rounded-3xl p-5 text-sm text-white/70">
              <Loader2 className="size-5 animate-spin text-cyan" /> Recomputing SHA-256 and checking the signature…
            </div>
          )}
          {!busy && outcome?.kind === "verified" && <VerdictCard result={outcome.result} source={outcome.source} />}
          {!busy && outcome?.kind === "sealed" && <ReceiptCard receipt={outcome.receipt} />}
          {!busy && outcome?.kind === "unknown" && media && (
            <NoProofCard fileName={media.name} sha256={outcome.sha256} size={media.size}>
              <div className="mt-4 flex flex-wrap gap-2">
                <Button variant="gold" onClick={() => void seal()}>
                  <Stamp className="size-4" /> Seal this file now
                </Button>
              </div>
              <p className="mt-2 text-xs text-white/40">
                Sealing proves the file stays unchanged from this moment on. It is marked as an imported file, not a live capture.
              </p>
            </NoProofCard>
          )}
          {!busy && !outcome && (
            <div className="glass-panel grid place-items-center rounded-3xl p-10 text-center">
              <FileCheck2 className="size-10 text-white/20" />
              <p className="mt-3 text-sm font-medium text-white/60">Results appear here</p>
              <p className="mt-1 max-w-xs text-xs text-white/35">Drop the media file. If you also drop its receipt, both are checked together.</p>
            </div>
          )}
        </div>
        )}
      </div>
    </section>
  );
}

/** Image path: Trust Score on the right, the three layer cards full-width underneath. */
function ImageForensics({ file, receipt, onSeal }: { file: File; receipt: VerificationResult | null; onSeal: () => void }) {
  const report = useForensicReport(file, receipt);
  const src = useMemo(() => URL.createObjectURL(file), [file]);
  useEffect(() => () => URL.revokeObjectURL(src), [src]);
  return (
    <>
      <div>
        <ForensicSummary report={report} />
      </div>
      <div className="lg:col-span-2">
        <ForensicLayers report={report} src={src} receipt={receipt} onSeal={onSeal} />
      </div>
    </>
  );
}

function Slot({ label, value, onClear }: { label: string; value: string; onClear?: () => void }) {
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-white/5 bg-black/30 px-3 py-2.5">
      <span className="w-16 shrink-0 text-[10px] font-semibold uppercase tracking-[0.16em] text-white/40">{label}</span>
      <span className="min-w-0 flex-1 truncate text-sm text-white/80">{value}</span>
      {onClear && (
        <button onClick={onClear} className="rounded-full p-1 text-white/40 hover:bg-white/10 hover:text-white" aria-label={`Remove ${label}`}>
          <X className="size-4" />
        </button>
      )}
    </div>
  );
}
