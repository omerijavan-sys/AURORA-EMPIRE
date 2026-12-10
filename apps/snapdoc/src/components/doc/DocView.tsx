"use client";

import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  CloudOff,
  Download,
  FileDown,
  FileText,
  Gavel,
  Loader2,
  Pencil,
  Pin,
  Plus,
  Receipt,
  RefreshCw,
  ScanText,
  Trash2,
  Type,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { PageEditor } from "@/components/scan/PageEditor";
import { ScanStudio } from "@/components/scan/ScanStudio";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { CopyButton } from "@/components/ui/CopyButton";
import { Dialog } from "@/components/ui/Dialog";
import { Panel } from "@/components/ui/Panel";
import { downloadText } from "@/lib/download";
import { usePageImage } from "@/lib/hooks/useImage";
import { blobToImg } from "@/lib/image/canvas";
import type { Img } from "@/lib/image/filters";
import { downscale } from "@/lib/image/geometry";
import type { DocKind } from "@/lib/intel/classify";
import { detectCurrency } from "@/lib/intel/text";
import { PREVIEW_SIDE } from "@/lib/scan/draft";
import { addPages, deleteDoc, editPage, editText, movePage, removePage, runOcr, safeFileName, setKind, useOcrJob } from "@/lib/scan/actions";
import { useDoc, vault } from "@/lib/vault/db";
import type { DocRecord, PageMeta } from "@/lib/vault/types";
import { ContractCard } from "./ContractCard";
import { PdfDialog } from "./PdfDialog";
import { ReceiptCard } from "./ReceiptCard";

const KINDS: { id: DocKind; label: string; icon: typeof Receipt }[] = [
  { id: "receipt", label: "Receipt / Invoice", icon: Receipt },
  { id: "contract", label: "Contract / Notice", icon: Gavel },
  { id: "general", label: "General", icon: FileText },
];

export function DocView({ id, onBack }: { id: string; onBack: () => void }) {
  const doc = useDoc(id);
  const job = useOcrJob(id);
  const [pageIdx, setPageIdx] = useState(0);
  const [overlay, setOverlay] = useState(true);
  const [pdf, setPdf] = useState(false);
  const [adding, setAdding] = useState(false);
  const [editingPage, setEditingPage] = useState<{ page: PageMeta; preview: Img } | null>(null);
  const [renaming, setRenaming] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (doc && pageIdx >= doc.pages.length) setPageIdx(Math.max(0, doc.pages.length - 1));
  }, [doc, pageIdx]);

  if (!doc)
    return (
      <Panel className="p-8 text-center">
        <p className="text-white/60">This document isn&apos;t in your vault. It may have been deleted.</p>
        <Button className="mt-4" onClick={onBack}>
          <ArrowLeft className="size-4" />
          Back
        </Button>
      </Panel>
    );

  const page = doc.pages[pageIdx];

  const openEditor = async (p: PageMeta) => {
    const blob = await vault.getImage(p.id, "original");
    if (!blob) return;
    setEditingPage({ page: p, preview: downscale(await blobToImg(blob), PREVIEW_SIDE) });
  };

  if (editingPage)
    return (
      <Panel className="p-4 sm:p-6">
        <p className="mb-4 text-sm text-white/55">Editing page {doc.pages.findIndex((p) => p.id === editingPage.page.id) + 1}. The text is read again when you save.</p>
        <PageEditor
          preview={editingPage.preview}
          edit={{ rotation: editingPage.page.rotation, quad: editingPage.page.quad, filter: editingPage.page.filter }}
          doneLabel="Save page"
          onCancel={() => setEditingPage(null)}
          onDone={async (edit) => {
            const pid = editingPage.page.id;
            setEditingPage(null);
            await editPage(doc.id, pid, edit).catch(() => {});
            setVersion((v) => v + 1);
          }}
        />
      </Panel>
    );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={onBack} className="!px-3" aria-label="Back">
          <ArrowLeft className="size-4" />
        </Button>
        <div className="min-w-0 flex-1 basis-[calc(100%-3.5rem)] sm:basis-0">
          {renaming ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const v = new FormData(e.currentTarget).get("title")?.toString().trim();
                if (v) void vault.update(doc.id, { title: v, titleAuto: false });
                setRenaming(false);
              }}
            >
              <input name="title" defaultValue={doc.title} autoFocus onBlur={(e) => e.currentTarget.form?.requestSubmit()} aria-label="Document name" className="w-full rounded-xl border border-gold/40 bg-white/5 px-3 py-1.5 text-xl font-semibold outline-none" />
            </form>
          ) : (
            <button onClick={() => setRenaming(true)} className="group flex max-w-full items-center gap-2 text-left">
              <h1 className="line-clamp-2 break-words text-xl font-semibold tracking-tight sm:text-2xl">{doc.title}</h1>
              <Pencil className="size-4 shrink-0 text-white/30 group-hover:text-gold" />
            </button>
          )}
          <p className="mt-0.5 text-xs text-white/45">
            {doc.pages.length} page{doc.pages.length === 1 ? "" : "s"} · {new Date(doc.createdAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}
            {doc.remote && " · synced from another device (text only)"}
          </p>
        </div>
        <div className="ml-auto flex gap-2">
          <Button onClick={() => void vault.update(doc.id, { pinned: !doc.pinned })} className={`!px-3 ${doc.pinned ? "text-gold" : ""}`} aria-label={doc.pinned ? "Unpin" : "Pin"} aria-pressed={!!doc.pinned}>
            <Pin className="size-4" />
          </Button>
          <Button variant="primary" onClick={() => setPdf(true)} disabled={doc.remote}>
            <FileDown className="size-4" />
            PDF & sign
          </Button>
        </div>
      </div>

      <OcrStatus doc={doc} job={job} />

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
        <Panel className="self-start p-3 sm:p-4 lg:sticky lg:top-20">
          {page && <PageViewer page={page} overlay={overlay} version={version} />}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Button onClick={() => setPageIdx((i) => Math.max(0, i - 1))} disabled={pageIdx === 0} className="!px-2.5" aria-label="Previous page">
              <ChevronLeft className="size-4" />
            </Button>
            <span className="text-sm tabular-nums text-white/60">
              {pageIdx + 1} / {doc.pages.length}
            </span>
            <Button onClick={() => setPageIdx((i) => Math.min(doc.pages.length - 1, i + 1))} disabled={pageIdx >= doc.pages.length - 1} className="!px-2.5" aria-label="Next page">
              <ChevronRight className="size-4" />
            </Button>
            <span className="flex-1" />
            <button
              onClick={() => setOverlay(!overlay)}
              aria-pressed={overlay}
              className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition ${overlay ? "border-cyan/50 bg-cyan/10 text-cyan" : "border-white/10 bg-white/5 text-white/60"}`}
            >
              <Type className="size-3.5" />
              Text overlay
            </button>
          </div>
          {!doc.remote && page && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              <SmallBtn onClick={() => void openEditor(page)} icon={Pencil} label="Crop & filter" />
              <SmallBtn onClick={() => void movePage(doc.id, page.id, -1).then(() => setPageIdx((i) => Math.max(0, i - 1)))} disabled={pageIdx === 0} icon={ChevronLeft} label="Move" />
              <SmallBtn onClick={() => void movePage(doc.id, page.id, 1).then(() => setPageIdx((i) => i + 1))} disabled={pageIdx >= doc.pages.length - 1} icon={ChevronRight} label="Move" />
              <SmallBtn onClick={() => setAdding(true)} icon={Plus} label="Add pages" />
              {doc.pages.length > 1 && <SmallBtn onClick={() => void removePage(doc.id, page.id)} icon={Trash2} label="Remove page" danger />}
            </div>
          )}
        </Panel>

        <div className="space-y-5">
          <Panel className="p-4 sm:p-5">
            <div className="mb-4 flex flex-wrap gap-1.5" role="radiogroup" aria-label="Document type">
              {KINDS.map((k) => (
                <button
                  key={k.id}
                  role="radio"
                  aria-checked={doc.kind === k.id}
                  onClick={() => void setKind(doc.id, k.id)}
                  disabled={!doc.text}
                  className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition disabled:opacity-40 ${
                    doc.kind === k.id ? "border-gold/60 bg-gold/15 text-gold" : "border-white/10 bg-white/5 text-white/60 hover:text-white"
                  }`}
                >
                  <k.icon className="size-3.5" />
                  {k.label}
                </button>
              ))}
              {doc.text && !doc.kindLocked && <span className="self-center text-[11px] text-white/35">detected automatically</span>}
            </div>
            {doc.insights?.kind === "receipt" && <ReceiptCard key={doc.updatedAt} docId={doc.id} r={doc.insights} />}
            {doc.insights?.kind === "contract" && <ContractCard c={doc.insights} currency={detectCurrency(doc.text)} />}
            {doc.insights?.kind === "general" && (
              <p className="text-sm text-white/60">
                {doc.insights.wordCount} words. Not a receipt or contract as far as SnapDoc can tell; pick a type above to analyse it anyway.
              </p>
            )}
            {!doc.insights && <p className="text-sm text-white/45">{doc.ocr === "done" ? "No text was found on these pages." : "The analysis appears once the text is read."}</p>}
          </Panel>

          <TextPanel doc={doc} />
        </div>
      </div>

      <div className="flex justify-end">
        <Button variant="danger" onClick={() => setConfirmDelete(true)}>
          <Trash2 className="size-4" />
          Delete document
        </Button>
      </div>

      {pdf && <PdfDialog doc={doc} onClose={() => setPdf(false)} />}
      {adding && (
        <Dialog title="Add pages" onClose={() => setAdding(false)} wide>
          <ScanStudio
            onOpen={() => {}}
            addTo={async (pages) => {
              setAdding(false);
              await addPages(doc.id, pages);
            }}
          />
        </Dialog>
      )}
      {confirmDelete && (
        <Dialog title="Delete this document?" onClose={() => setConfirmDelete(false)}>
          <p className="text-sm text-white/65">Its pages, text and analysis are erased from this device{doc.syncedAt ? " and from your synced devices" : ""}. This can&apos;t be undone.</p>
          <div className="mt-5 flex justify-end gap-2">
            <Button onClick={() => setConfirmDelete(false)}>Keep it</Button>
            <Button
              variant="danger"
              onClick={async () => {
                await deleteDoc(doc.id);
                onBack();
              }}
            >
              <Trash2 className="size-4" />
              Delete
            </Button>
          </div>
        </Dialog>
      )}
    </div>
  );
}

function SmallBtn({ onClick, icon: Icon, label, disabled, danger }: { onClick: () => void; icon: typeof Pencil; label: string; disabled?: boolean; danger?: boolean }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={`flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition disabled:opacity-30 ${danger ? "border-crimson/30 text-crimson/80 hover:bg-crimson/10" : "border-white/10 text-white/65 hover:bg-white/10 hover:text-white"}`}
    >
      <Icon className="size-3.5" />
      {label}
    </button>
  );
}

function OcrStatus({ doc, job }: { doc: DocRecord; job?: { page: number; pages: number; label: string; progress: number } }) {
  if (doc.ocr === "running" || job)
    return (
      <Panel className="glow-cyan overflow-hidden p-4" aria-live="polite">
        <div className="flex items-center gap-3">
          <ScanText className="size-5 shrink-0 animate-pulse text-cyan" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-cyan">
              {job?.label ?? "Starting"}
              {job && job.pages > 1 && <span className="font-normal text-white/50"> · page {job.page} of {job.pages}</span>}
            </p>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10">
              <div className="h-full rounded-full bg-gradient-to-r from-cyan to-sky-300 transition-[width] duration-300" style={{ width: `${Math.max(3, (job?.progress ?? 0) * 100)}%` }} />
            </div>
          </div>
          <span className="text-sm tabular-nums text-white/60">{Math.round((job?.progress ?? 0) * 100)}%</span>
        </div>
        <p className="mt-2 text-[11px] text-white/40">Reading happens in your browser. The first scan downloads the OCR engine once (about 5 MB); after that it works offline.</p>
      </Panel>
    );
  if (doc.ocr === "error")
    return (
      <Panel className="flex flex-wrap items-center gap-3 border-crimson/40 p-4">
        <CloudOff className="size-5 text-crimson" />
        <p className="min-w-0 flex-1 text-sm text-crimson">{doc.ocrError ?? "Couldn't read the text."}</p>
        <Button onClick={() => void runOcr(doc.id)}>
          <RefreshCw className="size-4" />
          Try again
        </Button>
      </Panel>
    );
  if (doc.ocr === "none" && !doc.remote)
    return (
      <Panel className="flex flex-wrap items-center gap-3 p-4">
        <ScanText className="size-5 text-cyan" />
        <p className="min-w-0 flex-1 text-sm text-white/70">The text on these pages hasn&apos;t been read yet.</p>
        <Button variant="primary" onClick={() => void runOcr(doc.id)}>
          Read text
        </Button>
      </Panel>
    );
  return null;
}

/** The scanned page with each recognised word outlined in cyan. Low-confidence words are dimmer. */
function PageViewer({ page, overlay, version }: { page: PageMeta; overlay: boolean; version: number }) {
  const { url, missing } = usePageImage(page.id, "processed", version);
  const [hover, setHover] = useState<number | null>(null);
  const words = page.words ?? [];
  return (
    <div className="mx-auto" style={{ maxWidth: `min(100%, calc(70dvh * ${page.width / page.height}))` }}>
      <div className="relative overflow-hidden rounded-2xl bg-white/5" style={{ aspectRatio: `${page.width} / ${page.height}` }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {url && <img src={url} alt="Scanned page" className="absolute inset-0 size-full" />}
        {!url && !missing && <Loader2 className="absolute inset-0 m-auto size-6 animate-spin text-white/40" />}
        {missing && <p className="absolute inset-0 grid place-items-center p-6 text-center text-sm text-white/50">The image of this page stays on the device that scanned it. The text below synced here.</p>}
        {overlay && url && words.length > 0 && (
          <svg viewBox="0 0 1000 1000" preserveAspectRatio="none" className="absolute inset-0 size-full">
            {words.map((w, i) => (
              <rect
                key={i}
                x={w.x * 1000}
                y={w.y * 1000}
                width={w.w * 1000}
                height={w.h * 1000}
                rx="2"
                fill={hover === i ? "rgb(6 182 212 / 0.35)" : "rgb(6 182 212 / 0.12)"}
                stroke="#06b6d4"
                strokeOpacity={w.c >= 70 ? 0.85 : 0.35}
                strokeWidth="1"
                vectorEffect="non-scaling-stroke"
                onPointerEnter={() => setHover(i)}
                onPointerLeave={() => setHover(null)}
              >
                <title>{`${w.t} (${w.c}% sure)`}</title>
              </rect>
            ))}
          </svg>
        )}
      </div>
    </div>
  );
}

function TextPanel({ doc }: { doc: DocRecord }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(doc.text);
  const conf = useMemo(() => {
    const c = doc.pages.map((p) => p.confidence).filter((x): x is number => typeof x === "number");
    return c.length ? Math.round(c.reduce((a, b) => a + b, 0) / c.length) : null;
  }, [doc.pages]);

  return (
    <Panel className="p-4 sm:p-5">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <h2 className="flex items-center gap-2 font-semibold">
          <ScanText className="size-4 text-cyan" />
          Extracted text
        </h2>
        {conf !== null && <Badge tone={conf >= 80 ? "ai" : "gold"}>{conf}% confidence</Badge>}
        <span className="flex-1" />
        {doc.text && !editing && (
          <>
            <CopyButton value={doc.text} label="Copy all" />
            <button onClick={() => downloadText(doc.text, safeFileName(doc.title, "txt"), "text/plain")} className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-xs font-medium text-white/75 hover:bg-white/10">
              <Download className="size-3.5" />
              .txt
            </button>
            <button
              onClick={() => {
                setDraft(doc.text);
                setEditing(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-xs font-medium text-white/75 hover:bg-white/10"
            >
              <Pencil className="size-3.5" />
              Fix
            </button>
          </>
        )}
      </div>
      {editing ? (
        <div className="space-y-2">
          <textarea value={draft} onChange={(e) => setDraft(e.target.value)} rows={14} aria-label="Edit text" className="w-full rounded-2xl border border-cyan/30 bg-black/30 p-3 font-mono text-sm leading-relaxed outline-none focus:border-cyan/60" />
          <div className="flex justify-end gap-2">
            <Button onClick={() => setEditing(false)}>Cancel</Button>
            <Button
              variant="primary"
              onClick={() => {
                void editText(doc.id, draft);
                setEditing(false);
              }}
            >
              Save & re-analyse
            </Button>
          </div>
        </div>
      ) : doc.text ? (
        <div className="ocr-text max-h-[28rem] overflow-y-auto rounded-2xl border border-cyan/15 bg-black/30 p-3 font-mono text-[13px] leading-relaxed text-cyan-50/90 selection:bg-cyan/40">{doc.text}</div>
      ) : (
        <p className="text-sm text-white/40">{doc.ocr === "running" ? "Reading…" : "No text yet."}</p>
      )}
    </Panel>
  );
}
