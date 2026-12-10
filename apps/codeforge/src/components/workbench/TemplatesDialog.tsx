"use client";

import { Atom, Code2, Gamepad2, FlaskConical, Globe2, FileCode2 } from "lucide-react";
import { BLANKS, TEMPLATES, type Template } from "@/lib/templates";
import { Modal } from "../ui/Modal";

const ICONS: Record<string, typeof Atom> = {
  "react-glass": Atom,
  "canvas-game": Gamepad2,
  "python-lab": FlaskConical,
  "api-tester": Globe2,
  "blank-web": FileCode2,
  "blank-python": Code2,
};

export function TemplatesDialog({ open, onClose, onPick }: { open: boolean; onClose: () => void; onPick: (t: Template) => void }) {
  const card = (t: Template, big: boolean) => {
    const Icon = ICONS[t.id] ?? Code2;
    return (
      <button
        key={t.id}
        onClick={() => onPick(t)}
        className="group relative overflow-hidden rounded-2xl border border-white/10 bg-white/[0.03] p-4 text-left transition hover:-translate-y-0.5 hover:border-gold/40 hover:bg-white/[0.06]"
      >
        <div className={`absolute -right-10 -top-10 h-28 w-28 rounded-full bg-gradient-to-br ${t.accent} opacity-15 blur-2xl transition group-hover:opacity-30`} />
        <div className="flex items-center gap-3">
          <span className={`grid ${big ? "h-10 w-10" : "h-8 w-8"} place-items-center rounded-xl bg-gradient-to-br ${t.accent} text-black/80`}>
            <Icon className={big ? "h-5 w-5" : "h-4 w-4"} />
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-white">{t.name}</p>
            <p className="text-[10px] font-medium uppercase tracking-wider text-zinc-500">{t.runtime === "python" ? "Python · Pyodide" : "Web"}</p>
          </div>
        </div>
        {big && <p className="mt-3 text-xs leading-relaxed text-zinc-400">{t.blurb}</p>}
      </button>
    );
  };
  return (
    <Modal open={open} onClose={onClose} title="Start from a template" wide>
      <div className="grid gap-3 sm:grid-cols-2">{TEMPLATES.map((t) => card(t, true))}</div>
      <p className="mb-2 mt-5 text-[10px] font-semibold uppercase tracking-[0.18em] text-zinc-500">Blank</p>
      <div className="grid gap-3 sm:grid-cols-2">{BLANKS.map((t) => card(t, false))}</div>
      <p className="mt-4 text-xs text-zinc-500">Your current project is saved in your library first.</p>
    </Modal>
  );
}
