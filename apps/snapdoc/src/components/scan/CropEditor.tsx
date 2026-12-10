"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { imgToCanvas } from "@/lib/image/canvas";
import type { Img } from "@/lib/image/filters";
import type { Pt, Quad } from "@/lib/image/geometry";

/**
 * Shows the (rotated) page with four gold corner handles. Drag a corner, or an edge to move both its corners.
 * A loupe magnifies the area under your finger so corners can be placed precisely on a phone.
 */
export function CropEditor({ img, quad, onChange }: { img: Img; quad: Quad; onChange: (q: Quad) => void }) {
  const wrap = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [drag, setDrag] = useState<{ kind: "corner" | "edge"; i: number; start: Pt; q0: Quad } | null>(null);
  const [loupe, setLoupe] = useState<Pt | null>(null);
  const [box, setBox] = useState({ w: 1, h: 1 });
  const src = useMemo(() => imgToCanvas(img).toDataURL("image/jpeg", 0.85), [img]);

  useEffect(() => {
    if (canvasRef.current) imgToCanvas(img, canvasRef.current);
  }, [img]);

  const toNorm = (e: React.PointerEvent): Pt => {
    const r = wrap.current!.getBoundingClientRect();
    return { x: Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), y: Math.max(0, Math.min(1, (e.clientY - r.top) / r.height)) };
  };

  const down = (kind: "corner" | "edge", i: number) => (e: React.PointerEvent) => {
    e.preventDefault();
    (e.target as Element).setPointerCapture(e.pointerId);
    const r = wrap.current!.getBoundingClientRect();
    setBox({ w: r.width, h: r.height });
    setDrag({ kind, i, start: toNorm(e), q0: quad.map((p) => ({ ...p })) as Quad });
  };

  const move = (e: React.PointerEvent) => {
    if (!drag) return;
    const p = toNorm(e);
    const dx = p.x - drag.start.x;
    const dy = p.y - drag.start.y;
    const q = drag.q0.map((c) => ({ ...c })) as Quad;
    const clamp = (c: Pt) => ({ x: Math.max(0, Math.min(1, c.x)), y: Math.max(0, Math.min(1, c.y)) });
    if (drag.kind === "corner") {
      q[drag.i] = clamp({ x: drag.q0[drag.i].x + dx, y: drag.q0[drag.i].y + dy });
      setLoupe(q[drag.i]);
    } else {
      const a = drag.i;
      const b = (drag.i + 1) % 4;
      q[a] = clamp({ x: drag.q0[a].x + dx, y: drag.q0[a].y + dy });
      q[b] = clamp({ x: drag.q0[b].x + dx, y: drag.q0[b].y + dy });
    }
    onChange(q);
  };

  const up = () => {
    setDrag(null);
    setLoupe(null);
  };

  const pts = quad.map((p) => `${p.x * 1000},${p.y * 1000}`).join(" ");
  const aspect = img.width / img.height;

  return (
    <div className="relative mx-auto w-full select-none" style={{ maxWidth: `min(100%, calc(62dvh * ${aspect}))` }}>
      <div ref={wrap} className="touch-none relative w-full overflow-hidden rounded-2xl bg-black" style={{ aspectRatio: `${img.width} / ${img.height}` }} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        <canvas ref={canvasRef} className="absolute inset-0 size-full" aria-label="Page to crop" />
        <svg viewBox="0 0 1000 1000" preserveAspectRatio="none" className="absolute inset-0 size-full">
          <defs>
            <mask id="crop-mask">
              <rect width="1000" height="1000" fill="white" />
              <polygon points={pts} fill="black" />
            </mask>
          </defs>
          <rect width="1000" height="1000" fill="rgb(0 0 0 / 0.55)" mask="url(#crop-mask)" />
          <polygon points={pts} fill="rgb(245 158 11 / 0.06)" stroke="#f59e0b" strokeWidth="2.5" vectorEffect="non-scaling-stroke" />
          <polygon points={pts} fill="none" stroke="rgb(255 255 255 / 0.65)" strokeWidth="1" strokeDasharray="6 6" vectorEffect="non-scaling-stroke" className="animate-march" />
          {quad.map((p, i) => {
            const n = quad[(i + 1) % 4];
            return (
              <line
                key={`e${i}`}
                x1={p.x * 1000}
                y1={p.y * 1000}
                x2={n.x * 1000}
                y2={n.y * 1000}
                stroke="transparent"
                strokeWidth="28"
                vectorEffect="non-scaling-stroke"
                className="cursor-move"
                onPointerDown={down("edge", i)}
              />
            );
          })}
        </svg>
        {quad.map((p, i) => (
          <button
            key={i}
            type="button"
            aria-label={["Top-left corner", "Top-right corner", "Bottom-right corner", "Bottom-left corner"][i]}
            onPointerDown={down("corner", i)}
            onKeyDown={(e) => {
              const step = e.shiftKey ? 0.02 : 0.005;
              const d: Record<string, Pt> = { ArrowLeft: { x: -step, y: 0 }, ArrowRight: { x: step, y: 0 }, ArrowUp: { x: 0, y: -step }, ArrowDown: { x: 0, y: step } };
              if (!d[e.key]) return;
              e.preventDefault();
              const q = quad.map((c) => ({ ...c })) as Quad;
              q[i] = { x: Math.max(0, Math.min(1, q[i].x + d[e.key].x)), y: Math.max(0, Math.min(1, q[i].y + d[e.key].y)) };
              onChange(q);
            }}
            className="touch-none absolute grid size-11 -translate-x-1/2 -translate-y-1/2 cursor-grab place-items-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-cyan active:cursor-grabbing"
            style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%` }}
          >
            <span className="glow-gold size-5 rounded-full border-2 border-white bg-gold shadow-lg" />
          </button>
        ))}
        {loupe && (
          <div
            aria-hidden
            className="glow-gold pointer-events-none absolute size-28 overflow-hidden rounded-full border-2 border-gold bg-black"
            style={{ left: `calc(${loupe.x * 100}% - 3.5rem)`, top: `calc(${loupe.y * 100}% - ${loupe.y > 0.3 ? "9.5rem" : "-2.5rem"})` }}
          >
            <div
              className="absolute inset-0"
              style={{
                backgroundImage: `url(${src})`,
                backgroundSize: `${box.w * 3}px ${box.h * 3}px`,
                backgroundPosition: `${56 - loupe.x * box.w * 3}px ${56 - loupe.y * box.h * 3}px`,
                backgroundRepeat: "no-repeat",
              }}
            />
            <span className="absolute left-1/2 top-1/2 size-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-cyan" />
          </div>
        )}
      </div>
    </div>
  );
}
