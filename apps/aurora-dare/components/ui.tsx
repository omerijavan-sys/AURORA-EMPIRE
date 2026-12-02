"use client";

import { useEffect, useRef } from "react";
import { COLOURS } from "@/lib/game";
import { sounds } from "@/lib/sound";

// Written out in full so the styles for every colour are kept in the build.
const TONES = { pink: "btn-pink", violet: "btn-violet", gold: "btn-gold", green: "btn-green", dark: "btn-dark" } as const;

export function Button({
  tone = "pink",
  className = "",
  onClick,
  quiet = false,
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { tone?: keyof typeof TONES; quiet?: boolean }) {
  return (
    <button
      type="button"
      className={`btn ${TONES[tone]} ${className}`}
      onClick={(event) => {
        if (!quiet) sounds.tap();
        onClick?.(event);
      }}
      {...rest}
    />
  );
}

export function Screen({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <main
      className={`mx-auto flex min-h-screen w-full max-w-[520px] flex-col px-4 pb-[calc(env(safe-area-inset-bottom)+20px)] pt-[calc(env(safe-area-inset-top)+12px)] ${className}`}
      style={{ minHeight: "100dvh" }}
    >
      {children}
    </main>
  );
}

export function SoundButton({ on, onToggle }: { on: boolean; onToggle: () => void }) {
  return (
    <button type="button" onClick={onToggle} aria-pressed={on} aria-label={on ? "Turn sound off" : "Turn sound on"} className="grid h-12 w-12 place-items-center rounded-full border-2 border-line bg-panel">
      <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M4 9.5v5h3.5L13 19V5L7.5 9.5H4Z" fill="currentColor" />
        {on ? <path d="M16.5 9a4.4 4.4 0 0 1 0 6M19 6.5a8 8 0 0 1 0 11" /> : <path d="m16.5 9.5 5 5m0-5-5 5" />}
      </svg>
    </button>
  );
}

export function TopBar({ title, onBack, backLabel = "Back", right }: { title: string; onBack?: () => void; backLabel?: string; right?: React.ReactNode }) {
  return (
    <header className="mb-3 flex items-center gap-3">
      {onBack && (
        <button type="button" onClick={onBack} aria-label={backLabel} className="grid h-12 w-12 shrink-0 place-items-center rounded-full border-2 border-line bg-panel">
          <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
            <path d="M14.5 5 8 12l6.5 7" />
          </svg>
        </button>
      )}
      <h1 className="min-w-0 flex-1 truncate font-display text-xl uppercase">{title}</h1>
      {right}
    </header>
  );
}

/** A panel that rises from the bottom over a dimmed screen. */
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  const panel = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    panel.current?.focus();
    const key = (event: KeyboardEvent) => event.key === "Escape" && close.current();
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("keydown", key);
      before?.focus?.();
    };
  }, []);
  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/75" onClick={onClose}>
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        onClick={(event) => event.stopPropagation()}
        className="rise max-h-[88vh] w-full max-w-[520px] overflow-y-auto rounded-t-[28px] border-2 border-b-0 border-line bg-panel px-4 pb-[calc(env(safe-area-inset-bottom)+20px)] pt-4 outline-none"
        style={{ maxHeight: "88dvh" }}
      >
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 className="font-display text-xl uppercase">{title}</h2>
          <button type="button" onClick={onClose} className="quiet">
            Close
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Avatar({ name, colour, size = 40 }: { name: string; colour: number; size?: number }) {
  return (
    <span
      aria-hidden
      className="grid shrink-0 place-items-center rounded-full font-display text-night"
      style={{ width: size, height: size, background: COLOURS[colour % COLOURS.length], fontSize: size * 0.46 }}
    >
      {Array.from(name)[0]?.toUpperCase()}
    </span>
  );
}

/** A short message that shows at the top and goes away by itself. */
export function Toast({ text, onDone }: { text: string; onDone: () => void }) {
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    const timer = window.setTimeout(() => done.current(), 3200);
    return () => window.clearTimeout(timer);
  }, [text]);
  return (
    <div role="status" className="pop fixed inset-x-4 top-[calc(env(safe-area-inset-top)+12px)] z-50 mx-auto max-w-[480px] rounded-2xl border-2 border-gold bg-night px-4 py-3 text-center text-base font-bold">
      {text}
    </div>
  );
}
