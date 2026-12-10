"use client";

import { ArrowLeft, ArrowRight, Camera, FileText, ImagePlus, Loader2, Pencil, Receipt, ScanText, ShieldCheck, Signature, Trash2, Upload } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Panel, SectionTitle } from "@/components/ui/Panel";
import { imgToCanvas, renderPage } from "@/lib/image/canvas";
import { downscale } from "@/lib/image/geometry";
import { saveDraft, type DraftPage } from "@/lib/scan/actions";
import { draftFromFile } from "@/lib/scan/draft";
import { CameraCapture } from "./CameraCapture";
import { PageEditor } from "./PageEditor";

/** Collects pages from the camera or uploads, lets you fix each one, then saves them as one document and reads it. */
export function ScanStudio({ onOpen, addTo }: { onOpen: (id: string) => void; addTo?: (pages: DraftPage[]) => Promise<void> }) {
  const [pages, setPages] = useState<DraftPage[]>([]);
  const [camera, setCamera] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const addFiles = useCallback(async (files: FileList | File[]) => {
    const list = [...files].filter((f) => f.type.startsWith("image/") || /\.(jpe?g|png|webp|heic|heif|bmp|gif)$/i.test(f.name));
    if (!list.length) {
      setError("Choose image files (JPG, PNG, WebP or HEIC where your browser supports it).");
      return;
    }
    setError(null);
    for (let i = 0; i < list.length; i++) {
      setBusy(`Opening ${i + 1} of ${list.length}…`);
      try {
        const p = await draftFromFile(list[i]);
        setPages((ps) => [...ps, p]);
      } catch (err) {
        setError((err as Error).message);
      }
    }
    setBusy(null);
  }, []);

  // Paste an image from the clipboard (desktop).
  useEffect(() => {
    const paste = (e: ClipboardEvent) => {
      const files = [...(e.clipboardData?.files ?? [])].filter((f) => f.type.startsWith("image/"));
      if (files.length) void addFiles(files);
    };
    window.addEventListener("paste", paste);
    return () => window.removeEventListener("paste", paste);
  }, [addFiles]);

  const editingPage = pages.find((p) => p.id === editing);

  const save = async () => {
    setBusy("Saving and encrypting…");
    setError(null);
    try {
      if (addTo) {
        await addTo(pages);
        setPages([]);
      } else {
        const id = await saveDraft(pages, title);
        setPages([]);
        setTitle("");
        onOpen(id);
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const move = (id: string, dir: -1 | 1) =>
    setPages((ps) => {
      const i = ps.findIndex((p) => p.id === id);
      const j = i + dir;
      if (j < 0 || j >= ps.length) return ps;
      const next = [...ps];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });

  if (editingPage)
    return (
      <Panel className="p-4 sm:p-6">
        <SectionTitle eyebrow={`Page ${pages.indexOf(editingPage) + 1} of ${pages.length}`} title="Crop & enhance" />
        <PageEditor
          preview={editingPage.preview}
          edit={editingPage.edit}
          onCancel={() => setEditing(null)}
          onDone={(edit) => {
            setPages((ps) => ps.map((p) => (p.id === editingPage.id ? { ...p, edit } : p)));
            setEditing(null);
          }}
        />
      </Panel>
    );

  return (
    <div className="space-y-5">
      {camera && <CameraCapture count={pages.length} onClose={() => setCamera(false)} onPage={(p) => setPages((ps) => [...ps, p])} />}
      <input
        ref={fileInput}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(e) => {
          if (e.target.files) void addFiles(e.target.files);
          e.target.value = "";
        }}
      />

      {!addTo && (
        <SectionTitle eyebrow="Scanner Studio" title={pages.length ? "Your pages" : "Scan a document"}>
          {pages.length
            ? "Tap a page to fix its corners or change the filter. Add as many pages as you like, then save to read the text."
            : "Photograph or upload receipts, invoices, contracts and letters. SnapDoc straightens and cleans them, reads the text and checks what matters, all on this device."}
        </SectionTitle>
      )}

      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          void addFiles(e.dataTransfer.files);
        }}
        className={`glass-panel relative overflow-hidden rounded-3xl p-5 transition sm:p-8 ${dragOver ? "glow-gold" : ""}`}
      >
        {!pages.length && (
          <div aria-hidden className="pointer-events-none absolute inset-0 opacity-60">
            <div className="animate-scan absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-transparent via-cyan/10 to-transparent" />
          </div>
        )}
        <div className="relative grid gap-3 sm:grid-cols-2">
          <button onClick={() => setCamera(true)} className="glow-gold group flex items-center gap-4 rounded-3xl border border-gold/40 bg-gold/10 p-5 text-left transition hover:bg-gold/15 active:scale-[0.99]">
            <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-gold text-black">
              <Camera className="size-7" />
            </span>
            <span>
              <span className="block text-lg font-semibold text-gold">Open camera</span>
              <span className="block text-sm text-white/55">Live edge guide, multi-page</span>
            </span>
          </button>
          <button onClick={() => fileInput.current?.click()} className="group flex items-center gap-4 rounded-3xl border border-white/10 bg-white/5 p-5 text-left transition hover:bg-white/10 active:scale-[0.99]">
            <span className="grid size-14 shrink-0 place-items-center rounded-2xl border border-white/15 bg-white/5">
              <Upload className="size-7 text-white/80" />
            </span>
            <span>
              <span className="block text-lg font-semibold">Upload images</span>
              <span className="block text-sm text-white/55">Drop, paste or pick photos</span>
            </span>
          </button>
        </div>
        {busy && (
          <p className="relative mt-4 flex items-center gap-2 text-sm text-white/60">
            <Loader2 className="size-4 animate-spin" />
            {busy}
          </p>
        )}
        {error && <p className="relative mt-4 rounded-2xl border border-crimson/40 bg-crimson/10 p-3 text-sm text-crimson">{error}</p>}
      </div>

      {pages.length > 0 && (
        <Panel className="p-4 sm:p-6">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {pages.map((p, i) => (
              <DraftCard
                key={p.id}
                page={p}
                index={i}
                total={pages.length}
                onEdit={() => setEditing(p.id)}
                onMove={(d) => move(p.id, d)}
                onDelete={() => setPages((ps) => ps.filter((x) => x.id !== p.id))}
              />
            ))}
            <button onClick={() => fileInput.current?.click()} className="grid aspect-[3/4] place-items-center rounded-2xl border border-dashed border-white/15 text-white/45 transition hover:border-gold/50 hover:text-gold">
              <span className="flex flex-col items-center gap-2 text-sm">
                <ImagePlus className="size-6" />
                Add page
              </span>
            </button>
          </div>
          <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center">
            {!addTo && (
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Name (optional, we'll suggest one)"
                aria-label="Document name"
                className="min-w-0 flex-1 rounded-full border border-white/10 bg-white/5 px-4 py-2.5 text-sm outline-none placeholder:text-white/35 focus:border-gold/50"
              />
            )}
            <Button variant="primary" onClick={save} disabled={!!busy} className="sm:ml-auto">
              {busy ? <Loader2 className="size-4 animate-spin" /> : <ScanText className="size-4" />}
              {addTo ? `Add ${pages.length} page${pages.length === 1 ? "" : "s"}` : `Save & read text (${pages.length} page${pages.length === 1 ? "" : "s"})`}
            </Button>
          </div>
        </Panel>
      )}

      {!pages.length && !addTo && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { icon: ScanText, tone: "text-cyan", title: "Reads text on your phone", body: "OCR runs inside your browser. Copy any line, or search every document later." },
            { icon: Receipt, tone: "text-gold", title: "Understands receipts", body: "Finds the shop, date, items and total, and flags sums that don't add up." },
            { icon: FileText, tone: "text-crimson", title: "Explains contracts", body: "Lists obligations, deadlines and fees, and warns about risky clauses in plain English." },
            { icon: Signature, tone: "text-white", title: "Sign & export PDF", body: "Combine pages, draw your signature and download a searchable PDF." },
          ].map((f) => (
            <div key={f.title} className="glass rounded-3xl p-4">
              <f.icon className={`size-5 ${f.tone}`} />
              <p className="mt-3 text-sm font-semibold">{f.title}</p>
              <p className="mt-1 text-xs leading-relaxed text-white/50">{f.body}</p>
            </div>
          ))}
          <p className="flex items-center gap-2 text-xs text-white/40 sm:col-span-2 lg:col-span-4">
            <ShieldCheck className="size-4 text-cyan" />
            Images never leave this device. They are stored encrypted in this browser.
          </p>
        </div>
      )}
    </div>
  );
}

function DraftCard({ page, index, total, onEdit, onMove, onDelete }: { page: DraftPage; index: number; total: number; onEdit: () => void; onMove: (d: -1 | 1) => void; onDelete: () => void }) {
  const src = useMemo(() => imgToCanvas(renderPage(downscale(page.preview, 360), page.edit)).toDataURL("image/jpeg", 0.75), [page]);
  return (
    <div className="group relative overflow-hidden rounded-2xl border border-white/10 bg-white/5">
      <button onClick={onEdit} className="block aspect-[3/4] w-full bg-black/40" aria-label={`Edit page ${index + 1}`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt="" className="size-full object-contain" />
      </button>
      <span className="absolute left-2 top-2 rounded-full bg-black/70 px-2 py-0.5 text-[11px] font-semibold tabular-nums">{index + 1}</span>
      <div className="flex items-center justify-between gap-1 border-t border-white/10 p-1.5">
        <button onClick={() => onMove(-1)} disabled={index === 0} className="rounded-full p-1.5 text-white/60 hover:bg-white/10 disabled:opacity-25" aria-label="Move earlier">
          <ArrowLeft className="size-4" />
        </button>
        <button onClick={onEdit} className="rounded-full p-1.5 text-gold hover:bg-gold/10" aria-label="Crop and enhance">
          <Pencil className="size-4" />
        </button>
        <button onClick={onDelete} className="rounded-full p-1.5 text-crimson/80 hover:bg-crimson/10" aria-label="Remove page">
          <Trash2 className="size-4" />
        </button>
        <button onClick={() => onMove(1)} disabled={index === total - 1} className="rounded-full p-1.5 text-white/60 hover:bg-white/10 disabled:opacity-25" aria-label="Move later">
          <ArrowRight className="size-4" />
        </button>
      </div>
    </div>
  );
}
