"use client";

import type { PointerEvent as RPointerEvent } from "react";

/** A drag handle. Reports the pointer position (clientX or clientY) while dragging. */
export function Resizer({ axis, onDrag, onDone, label }: { axis: "x" | "y"; onDrag: (pos: number) => void; onDone?: () => void; label: string }) {
  const down = (e: RPointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    document.body.classList.add(axis === "x" ? "dragging-x" : "dragging-y");
    const move = (ev: PointerEvent) => onDrag(axis === "x" ? ev.clientX : ev.clientY);
    const up = () => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
      document.body.classList.remove("dragging-x", "dragging-y");
      onDone?.();
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
  };
  return (
    <div
      role="separator"
      aria-label={label}
      aria-orientation={axis === "x" ? "vertical" : "horizontal"}
      onPointerDown={down}
      className={`group relative z-10 shrink-0 touch-none ${axis === "x" ? "w-1.5 cursor-col-resize" : "h-1.5 cursor-row-resize"}`}
    >
      <span
        className={`absolute rounded-full bg-white/5 transition group-hover:bg-gradient-to-b group-hover:from-crimson group-hover:to-gold ${
          axis === "x" ? "inset-y-0 left-1/2 w-px -translate-x-1/2 group-hover:w-0.5" : "inset-x-0 top-1/2 h-px -translate-y-1/2 group-hover:h-0.5"
        }`}
      />
    </div>
  );
}
