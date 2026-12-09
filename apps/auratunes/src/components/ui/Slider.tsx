"use client";

import { useCallback, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { clamp } from "@/lib/format";

interface Props {
  /** 0..1 */
  value: number;
  onChange?: (v: number) => void;
  /** fires once when the user releases (or presses a key) */
  onCommit?: (v: number) => void;
  label: string;
  valueText?: string;
  size?: "sm" | "md";
  className?: string;
}

/** Accessible, pointer-draggable glowing crimson→gold slider (used for scrubbing and volume). */
export function Slider({ value, onChange, onCommit, label, valueText, size = "md", className = "" }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<number | null>(null);

  const fromEvent = useCallback((e: PointerEvent) => {
    const r = ref.current!.getBoundingClientRect();
    return clamp((e.clientX - r.left) / r.width);
  }, []);

  const shown = drag ?? value;
  const h = size === "sm" ? "h-1" : "h-1.5";

  const onKey = (e: KeyboardEvent) => {
    const step = e.shiftKey ? 0.1 : 0.02;
    let v: number | null = null;
    if (e.key === "ArrowRight" || e.key === "ArrowUp") v = clamp(value + step);
    if (e.key === "ArrowLeft" || e.key === "ArrowDown") v = clamp(value - step);
    if (e.key === "Home") v = 0;
    if (e.key === "End") v = 1;
    if (v !== null) {
      e.preventDefault();
      onChange?.(v);
      onCommit?.(v);
    }
  };

  return (
    <div
      ref={ref}
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(shown * 100)}
      aria-valuetext={valueText}
      onKeyDown={onKey}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        const v = fromEvent(e);
        setDrag(v);
        onChange?.(v);
      }}
      onPointerMove={(e) => {
        if (drag === null) return;
        const v = fromEvent(e);
        setDrag(v);
        onChange?.(v);
      }}
      onPointerUp={(e) => {
        if (drag === null) return;
        const v = fromEvent(e);
        setDrag(null);
        onCommit?.(v);
      }}
      onPointerCancel={() => setDrag(null)}
      className={`group/slider relative flex w-full cursor-pointer touch-none items-center py-2 outline-none ${className}`}
    >
      <div className={`relative w-full rounded-full bg-white/10 ${h} transition-[height] group-hover/slider:h-2 group-focus-visible/slider:ring-2 group-focus-visible/slider:ring-gold/60`}>
        <div
          className="aura-gradient absolute inset-y-0 left-0 rounded-full shadow-[0_0_14px_2px_rgba(239,68,68,0.55),0_0_22px_4px_rgba(245,158,11,0.25)]"
          style={{ width: `${shown * 100}%` }}
        />
        <div
          className={`absolute top-1/2 size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow-[0_0_12px_3px_rgba(245,158,11,0.7)] transition-transform ${
            drag !== null ? "scale-125" : "scale-0 group-hover/slider:scale-100 group-focus-visible/slider:scale-100"
          }`}
          style={{ left: `${shown * 100}%` }}
        />
      </div>
    </div>
  );
}
