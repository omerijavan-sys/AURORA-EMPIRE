"use client";

import { Check, Crop, RotateCcw, RotateCw, ScanSearch, Sparkles, Undo2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { imgToCanvas, renderPage, type PageEdit } from "@/lib/image/canvas";
import { FILTERS, rotateQuarter, type FilterId, type Img } from "@/lib/image/filters";
import { FULL_QUAD, detectDocument, downscale, isFullQuad, rotateQuad, type Quad } from "@/lib/image/geometry";
import { rememberFilter } from "@/lib/scan/draft";
import { CropEditor } from "./CropEditor";

/** Crop / rotate / enhance one page. Works on a preview-size copy; the full-size page is rendered when saved. */
export function PageEditor({ preview, edit, onDone, onCancel, doneLabel = "Done" }: { preview: Img; edit: PageEdit; onDone: (e: PageEdit) => void; onCancel: () => void; doneLabel?: string }) {
  const [draft, setDraft] = useState<PageEdit>(edit);
  const [mode, setMode] = useState<"crop" | "enhance">(isFullQuad(edit.quad) ? "crop" : "enhance");
  const rotated = useMemo(() => rotateQuarter(preview, draft.rotation), [preview, draft.rotation]);
  const out = useMemo(() => (mode === "enhance" ? renderPage(preview, draft) : null), [preview, draft, mode]);
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (out && canvas.current) imgToCanvas(out, canvas.current);
  }, [out]);

  const rotate = (dir: 1 | -1) => setDraft((d) => ({ ...d, rotation: (d.rotation + dir + 4) % 4, quad: rotateQuad(d.quad, dir === 1 ? 1 : 3) }));
  const auto = () => {
    const det = detectDocument(rotated);
    setDraft((d) => ({ ...d, quad: det.confidence >= 0.1 ? det.quad : FULL_QUAD }));
  };
  const setFilter = (f: FilterId) => {
    rememberFilter(f);
    setDraft((d) => ({ ...d, filter: f }));
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex rounded-full border border-white/10 bg-white/5 p-1" role="tablist" aria-label="Edit mode">
          {(
            [
              ["crop", "Crop", Crop],
              ["enhance", "Enhance", Sparkles],
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              role="tab"
              aria-selected={mode === id}
              onClick={() => setMode(id)}
              className={`flex items-center gap-1.5 rounded-full px-4 py-1.5 text-sm font-medium transition ${mode === id ? "bg-white/12 text-white" : "text-white/55 hover:text-white"}`}
            >
              <Icon className="size-4" />
              {label}
            </button>
          ))}
        </div>
        <div className="flex gap-1.5">
          <Button onClick={() => rotate(-1)} aria-label="Rotate left" className="!px-3">
            <RotateCcw className="size-4" />
          </Button>
          <Button onClick={() => rotate(1)} aria-label="Rotate right" className="!px-3">
            <RotateCw className="size-4" />
          </Button>
          {mode === "crop" && (
            <>
              <Button onClick={auto} aria-label="Detect edges" className="!px-3" title="Detect page edges">
                <ScanSearch className="size-4" />
              </Button>
              <Button onClick={() => setDraft((d) => ({ ...d, quad: FULL_QUAD }))} aria-label="Reset crop" className="!px-3" title="Use the whole photo">
                <Undo2 className="size-4" />
              </Button>
            </>
          )}
        </div>
      </div>

      {mode === "crop" ? (
        <>
          <CropEditor img={rotated} quad={draft.quad} onChange={(quad: Quad) => setDraft((d) => ({ ...d, quad }))} />
          <p className="text-center text-xs text-white/45">Drag the gold corners onto the page edges. The page is flattened when you enhance it.</p>
        </>
      ) : (
        <>
          <div className="relative mx-auto overflow-hidden rounded-2xl bg-white/5" style={{ maxWidth: out ? `min(100%, calc(62dvh * ${out.width / out.height}))` : undefined }}>
            <canvas ref={canvas} className="block h-auto w-full" aria-label="Enhanced page preview" />
          </div>
          <FilterStrip preview={preview} edit={draft} onPick={setFilter} />
        </>
      )}

      <div className="flex justify-end gap-2">
        <Button onClick={onCancel}>Cancel</Button>
        {mode === "crop" ? (
          <Button variant="primary" onClick={() => setMode("enhance")}>
            <Sparkles className="size-4" />
            Enhance
          </Button>
        ) : (
          <Button variant="primary" onClick={() => onDone(draft)}>
            <Check className="size-4" />
            {doneLabel}
          </Button>
        )}
      </div>
    </div>
  );
}

function FilterStrip({ preview, edit, onPick }: { preview: Img; edit: PageEdit; onPick: (f: FilterId) => void }) {
  const small = useMemo(() => downscale(preview, 220), [preview]);
  const thumbs = useMemo(() => {
    const out: Partial<Record<FilterId, string>> = {};
    for (const f of FILTERS) out[f.id] = imgToCanvas(renderPage(small, { ...edit, filter: f.id })).toDataURL("image/jpeg", 0.7);
    return out;
    // Thumbnails only need to follow the crop and rotation, not the current filter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [small, edit.rotation, edit.quad]);
  return (
    <div className="grid grid-cols-4 gap-2" role="radiogroup" aria-label="Filter">
      {FILTERS.map((f) => (
        <button
          key={f.id}
          role="radio"
          aria-checked={edit.filter === f.id}
          onClick={() => onPick(f.id)}
          className={`group overflow-hidden rounded-2xl border text-left transition ${edit.filter === f.id ? "glow-gold border-gold/60 bg-gold/10" : "border-white/10 bg-white/5 hover:border-white/25"}`}
        >
          <span className="block aspect-[3/4] overflow-hidden bg-black/40">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={thumbs[f.id]} alt="" className="size-full object-cover object-top" />
          </span>
          <span className="block px-2 py-1.5">
            <span className={`block truncate text-[11px] font-semibold ${edit.filter === f.id ? "text-gold" : "text-white/80"}`}>{f.label}</span>
            <span className="hidden truncate text-[10px] text-white/40 sm:block">{f.hint}</span>
          </span>
        </button>
      ))}
    </div>
  );
}
