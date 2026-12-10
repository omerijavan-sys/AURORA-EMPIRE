"use client";

import { Eraser, Undo2 } from "lucide-react";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { signatureShape, strokeToPath, type Stroke } from "@/lib/pdf/signature";
import type { Signature } from "@/lib/vault/types";

export const INKS = [
  { id: "#0b1f66", label: "Blue ink" },
  { id: "#111111", label: "Black ink" },
  { id: "#9f1239", label: "Red ink" },
];

/** Smooth vector signature pad for finger, stylus or mouse. Pressure-like width comes from drawing speed. */
export function SignaturePad({ onSave, onCancel }: { onSave: (s: Signature) => void; onCancel: () => void }) {
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [color, setColor] = useState(INKS[0].id);
  const current = useRef<Stroke | null>(null);
  const svg = useRef<SVGSVGElement>(null);
  const [, force] = useState(0);
  const W = 600;
  const H = 240;

  const point = (e: React.PointerEvent) => {
    const r = svg.current!.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H, t: e.timeStamp };
  };

  const down = (e: React.PointerEvent) => {
    e.preventDefault();
    svg.current!.setPointerCapture(e.pointerId);
    current.current = [point(e)];
    force((n) => n + 1);
  };
  const move = (e: React.PointerEvent) => {
    if (!current.current) return;
    // Coalesced events give smoother curves on fast strokes.
    const evs = (e.nativeEvent as PointerEvent).getCoalescedEvents?.() ?? [e.nativeEvent];
    for (const ev of evs) current.current.push(point({ clientX: ev.clientX, clientY: ev.clientY, timeStamp: ev.timeStamp } as React.PointerEvent));
    force((n) => n + 1);
  };
  const up = () => {
    const done = current.current;
    current.current = null;
    if (done?.length) setStrokes((s) => [...s, done]);
  };

  const all = current.current ? [...strokes, current.current] : strokes;

  return (
    <div className="space-y-3">
      <div className="relative overflow-hidden rounded-2xl border border-white/15 bg-[#f7f5ef]">
        <svg
          ref={svg}
          viewBox={`0 0 ${W} ${H}`}
          className="touch-none block w-full cursor-crosshair"
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
          role="img"
          aria-label="Signature pad: draw your signature"
        >
          <line x1="40" y1={H - 54} x2={W - 40} y2={H - 54} stroke="#c9c3b4" strokeWidth="1.5" strokeDasharray="6 6" />
          <text x="40" y={H - 30} fontSize="14" fill="#a39d8e">
            Sign above the line
          </text>
          <path d={all.map((s) => strokeToPath(s)).join("")} fill={color} />
        </svg>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {INKS.map((ink) => (
          <button
            key={ink.id}
            onClick={() => setColor(ink.id)}
            aria-label={ink.label}
            aria-pressed={color === ink.id}
            className={`size-8 rounded-full border-2 transition ${color === ink.id ? "scale-110 border-gold" : "border-white/20"}`}
            style={{ background: ink.id }}
          />
        ))}
        <span className="flex-1" />
        <Button onClick={() => setStrokes((s) => s.slice(0, -1))} disabled={!strokes.length} className="!px-3" aria-label="Undo last stroke">
          <Undo2 className="size-4" />
        </Button>
        <Button onClick={() => setStrokes([])} disabled={!strokes.length} className="!px-3" aria-label="Clear">
          <Eraser className="size-4" />
        </Button>
      </div>
      <div className="flex justify-end gap-2">
        <Button onClick={onCancel}>Cancel</Button>
        <Button
          variant="primary"
          disabled={!strokes.length}
          onClick={() => {
            const shape = signatureShape(strokes);
            if (shape) onSave({ ...shape, color });
          }}
        >
          Use signature
        </Button>
      </div>
    </div>
  );
}
