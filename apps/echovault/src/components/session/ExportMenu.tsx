"use client";

import { Braces, Check, ClipboardCopy, Download, FileText } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { copyText, downloadText } from "@/lib/download";
import { fileSlug, toJson, toMarkdown } from "@/lib/notes/export";
import type { Session } from "@/lib/vault/types";

export function ExportMenu({ session }: { session: Session }) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    window.addEventListener("mousedown", close);
    return () => window.removeEventListener("mousedown", close);
  }, [open]);

  const name = fileSlug(session.title);
  const item = "flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm text-white/80 hover:bg-white/10 hover:text-white";

  return (
    <div ref={box} className="relative">
      <button type="button" onClick={() => setOpen((o) => !o)} className="glass inline-flex items-center gap-2 rounded-full px-4 py-2.5 text-sm font-semibold text-white/90 hover:bg-white/10" aria-expanded={open}>
        <Download className="size-4" /> Export
      </button>
      {open && (
        <div className="glass-panel animate-rise absolute right-0 z-40 mt-2 w-60 rounded-2xl p-1.5">
          <button type="button" className={item} onClick={() => (downloadText(toMarkdown(session), `${name}.md`, "text/markdown"), setOpen(false))}>
            <FileText className="size-4 text-cyan" /> Markdown (.md)
          </button>
          <button type="button" className={item} onClick={() => (downloadText(toJson(session), `${name}.json`, "application/json"), setOpen(false))}>
            <Braces className="size-4 text-gold" /> JSON (.json)
          </button>
          <button
            type="button"
            className={item}
            onClick={async () => {
              if (await copyText(toMarkdown(session))) {
                setCopied(true);
                setTimeout(() => (setCopied(false), setOpen(false)), 900);
              }
            }}
          >
            {copied ? <Check className="size-4 text-emerald" /> : <ClipboardCopy className="size-4 text-white/60" />} Copy as Markdown
          </button>
        </div>
      )}
    </div>
  );
}
