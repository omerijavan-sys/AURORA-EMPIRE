"use client";

import { Download, Loader2, PenLine, Share2, Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { downloadBlob, formatBytes } from "@/lib/download";
import { usePageImage } from "@/lib/hooks/useImage";
import type { PageSize } from "@/lib/pdf/build";
import { exportPdf, safeFileName } from "@/lib/scan/actions";
import { vault } from "@/lib/vault/db";
import type { DocRecord, Stamp } from "@/lib/vault/types";
import { SignaturePad } from "./SignaturePad";

export function PdfDialog({ doc, onClose }: { doc: DocRecord; onClose: () => void }) {
  const [size, setSize] = useState<PageSize>("a4");
  const [textLayer, setTextLayer] = useState(true);
  const [drawing, setDrawing] = useState(false);
  const [page, setPage] = useState(doc.stamps?.[0]?.page ?? doc.pages.length - 1);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const stamp = doc.stamps?.find((s) => s.page === page);

  const setStamp = (s: Stamp | null) => {
    const others = (doc.stamps ?? []).filter((x) => x.page !== page);
    void vault.update(doc.id, { stamps: s ? [...others, s] : others });
  };

  const build = async () => {
    setBusy(true);
    setError(null);
    try {
      return await exportPdf(doc, { pageSize: size, textLayer, withSignature: !!doc.signature });
    } catch (err) {
      setError((err as Error).message);
      return null;
    } finally {
      setBusy(false);
    }
  };

  const download = async () => {
    const blob = await build();
    if (!blob) return;
    downloadBlob(blob, safeFileName(doc.title, "pdf"));
    setDone(`Saved ${safeFileName(doc.title, "pdf")} (${formatBytes(blob.size)})`);
  };

  const canShare = typeof navigator !== "undefined" && "canShare" in navigator;
  const share = async () => {
    const blob = await build();
    if (!blob) return;
    const file = new File([blob], safeFileName(doc.title, "pdf"), { type: "application/pdf" });
    try {
      if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], title: doc.title });
      else downloadBlob(blob, file.name);
    } catch {
      // Share sheet dismissed.
    }
  };

  if (drawing)
    return (
      <Dialog title="Draw your signature" onClose={() => setDrawing(false)} wide>
        <SignaturePad
          onCancel={() => setDrawing(false)}
          onSave={(signature) => {
            const stamps = doc.stamps?.length ? doc.stamps : [{ page, cx: 0.7, cy: 0.86, w: 0.32 }];
            void vault.update(doc.id, { signature, stamps });
            setDrawing(false);
          }}
        />
      </Dialog>
    );

  return (
    <Dialog title="Export PDF" onClose={onClose} wide>
      <div className="grid gap-5 md:grid-cols-[1fr_1.1fr]">
        <div className="space-y-4">
          <fieldset>
            <legend className="mb-2 text-xs font-semibold uppercase tracking-wider text-white/45">Page size</legend>
            <div className="flex gap-2">
              {(
                [
                  ["a4", "A4"],
                  ["letter", "Letter"],
                  ["fit", "Fit to scan"],
                ] as const
              ).map(([id, label]) => (
                <button key={id} onClick={() => setSize(id)} aria-pressed={size === id} className={`rounded-full border px-3.5 py-1.5 text-sm transition ${size === id ? "border-gold/60 bg-gold/15 text-gold" : "border-white/10 bg-white/5 text-white/70"}`}>
                  {label}
                </button>
              ))}
            </div>
          </fieldset>
          <label className="flex items-start gap-3 rounded-2xl border border-white/10 bg-white/5 p-3 text-sm">
            <input type="checkbox" checked={textLayer} onChange={(e) => setTextLayer(e.target.checked)} className="mt-0.5 accent-[#06b6d4]" />
            <span>
              <span className="font-medium text-cyan">Searchable text layer</span>
              <span className="block text-xs text-white/50">Adds the recognised text invisibly, so you can search and copy it in any PDF reader.</span>
            </span>
          </label>

          <div className="rounded-2xl border border-white/10 bg-white/5 p-3">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-white/45">Signature</p>
            {doc.signature ? (
              <div className="space-y-3">
                <div className="flex items-center gap-3">
                  <div className="grid h-14 flex-1 place-items-center rounded-xl bg-[#f7f5ef] p-1">
                    <svg viewBox={`0 0 ${doc.signature.width} ${doc.signature.height}`} className="h-full max-w-full">
                      <path d={doc.signature.path} fill={doc.signature.color} />
                    </svg>
                  </div>
                  <Button onClick={() => setDrawing(true)} className="!px-3" aria-label="Redraw signature">
                    <PenLine className="size-4" />
                  </Button>
                  <Button variant="danger" onClick={() => void vault.update(doc.id, { signature: undefined, stamps: [] })} className="!px-3" aria-label="Remove signature">
                    <Trash2 className="size-4" />
                  </Button>
                </div>
                {doc.pages.length > 1 && (
                  <label className="flex items-center gap-2 text-sm text-white/70">
                    Page
                    <select value={page} onChange={(e) => setPage(Number(e.target.value))} className="rounded-full border border-white/10 bg-charcoal px-3 py-1.5">
                      {doc.pages.map((_, i) => (
                        <option key={i} value={i}>
                          {i + 1}
                          {doc.stamps?.some((s) => s.page === i) ? " (signed)" : ""}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                {stamp ? (
                  <label className="block text-sm text-white/70">
                    Size
                    <input type="range" min={0.12} max={0.7} step={0.01} value={stamp.w} onChange={(e) => setStamp({ ...stamp, w: Number(e.target.value) })} className="mt-1 w-full accent-[#f59e0b]" />
                  </label>
                ) : (
                  <Button variant="gold" onClick={() => setStamp({ page, cx: 0.7, cy: 0.86, w: 0.32 })}>
                    Sign page {page + 1}
                  </Button>
                )}
                {stamp && (
                  <button onClick={() => setStamp(null)} className="text-xs text-crimson/80 hover:text-crimson">
                    Remove from page {page + 1}
                  </button>
                )}
              </div>
            ) : (
              <Button variant="gold" onClick={() => setDrawing(true)}>
                <PenLine className="size-4" />
                Draw signature
              </Button>
            )}
          </div>
        </div>

        <StampPreview doc={doc} page={page} stamp={stamp} onMove={setStamp} />
      </div>

      {error && <p className="mt-4 rounded-2xl border border-crimson/40 bg-crimson/10 p-3 text-sm text-crimson">{error}</p>}
      {done && <p className="mt-4 text-sm text-cyan">{done}</p>}
      <div className="mt-5 flex flex-wrap justify-end gap-2">
        {canShare && (
          <Button onClick={share} disabled={busy}>
            <Share2 className="size-4" />
            Share
          </Button>
        )}
        <Button variant="primary" onClick={download} disabled={busy}>
          {busy ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />}
          Download PDF ({doc.pages.length} page{doc.pages.length === 1 ? "" : "s"})
        </Button>
      </div>
      <p className="mt-3 text-right text-[11px] text-white/35">Built in your browser with pdf-lib. Nothing is uploaded.</p>
    </Dialog>
  );
}

/** The page with the signature on it. Drag the signature to place it. */
function StampPreview({ doc, page, stamp, onMove }: { doc: DocRecord; page: number; stamp?: Stamp; onMove: (s: Stamp) => void }) {
  const p = doc.pages[page];
  const { url, missing } = usePageImage(p?.id);
  const box = useRef<HTMLDivElement>(null);
  const drag = useRef<{ dx: number; dy: number } | null>(null);
  const sig = doc.signature;

  const pos = (e: React.PointerEvent) => {
    const r = box.current!.getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
  };

  if (!p) return null;
  return (
    <div className="mx-auto w-full" style={{ maxWidth: `min(100%, calc(56dvh * ${p.width / p.height}))` }}>
      <div ref={box} className="touch-none relative overflow-hidden rounded-xl bg-white/5 shadow-2xl" style={{ aspectRatio: `${p.width} / ${p.height}` }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {url && <img src={url} alt={`Page ${page + 1}`} className="absolute inset-0 size-full" draggable={false} />}
        {missing && <p className="absolute inset-0 grid place-items-center p-4 text-center text-xs text-white/50">This page's image is on another device.</p>}
        {sig && stamp && (
          <div
            className="absolute cursor-move rounded border border-dashed border-gold/80 bg-gold/5"
            style={{ left: `${(stamp.cx - stamp.w / 2) * 100}%`, top: `calc(${stamp.cy * 100}% - ${((stamp.w * sig.height) / sig.width / 2) * 100 * (p.width / p.height)}%)`, width: `${stamp.w * 100}%`, aspectRatio: `${sig.width} / ${sig.height}` }}
            onPointerDown={(e) => {
              e.preventDefault();
              (e.target as Element).setPointerCapture(e.pointerId);
              const q = pos(e);
              drag.current = { dx: q.x - stamp.cx, dy: q.y - stamp.cy };
            }}
            onPointerMove={(e) => {
              if (!drag.current) return;
              const q = pos(e);
              onMove({ ...stamp, cx: Math.max(0, Math.min(1, q.x - drag.current.dx)), cy: Math.max(0, Math.min(1, q.y - drag.current.dy)) });
            }}
            onPointerUp={() => (drag.current = null)}
            onPointerCancel={() => (drag.current = null)}
            role="img"
            aria-label="Signature, drag to move"
          >
            <svg viewBox={`0 0 ${sig.width} ${sig.height}`} className="pointer-events-none size-full">
              <path d={sig.path} fill={sig.color} />
            </svg>
          </div>
        )}
      </div>
      {sig && stamp && <p className="mt-2 text-center text-xs text-white/45">Drag the signature into place.</p>}
    </div>
  );
}
