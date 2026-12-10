"use client";

import { AlertCircle, ArrowRight, Download, Eye, Loader2, Lock } from "lucide-react";
import { useEffect, useState } from "react";
import { StudyPanel } from "@/components/session/StudyPanel";
import { Logo } from "@/components/shell/Logo";
import { Badge } from "@/components/ui/Badge";
import { downloadText } from "@/lib/download";
import { fileSlug, toMarkdown } from "@/lib/notes/export";
import { loadSharedNotes, type LoadedNotes } from "@/lib/share/client";
import { formatClock } from "@/lib/transcript";

/** Read-only study page for /notes/<id>/ (D1) or /notes/?id=…#d=… (notes carried in the link). */
export function PublicNotes({ initialId = null }: { initialId?: string | null }) {
  const [state, setState] = useState<{ loading: true } | { loading: false; data?: LoadedNotes; error?: string }>({ loading: true });

  useEffect(() => {
    // Static export serves one shell for every /notes/<id>/, so the real id comes from the URL.
    const fromPath = window.location.pathname.match(/\/notes\/([^/?#]+)\/?$/)?.[1];
    const fromQuery = new URLSearchParams(window.location.search).get("id");
    const id = (fromPath && fromPath !== "_" ? decodeURIComponent(fromPath) : null) ?? fromQuery ?? initialId;
    loadSharedNotes(id, window.location.hash)
      .then((data) => {
        setState({ loading: false, data });
        document.title = `${data.notes.title} · EchoVault study notes`;
      })
      .catch((err: Error) => setState({ loading: false, error: err.message }));
  }, [initialId]);

  const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

  return (
    <div className="relative min-h-dvh">
      <div aria-hidden className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="animate-drift absolute -left-40 -top-40 size-[34rem] rounded-full bg-gold/10 blur-[120px]" />
        <div className="animate-drift absolute -right-40 top-1/3 size-[30rem] rounded-full bg-cyan/10 blur-[120px] [animation-delay:-8s]" />
      </div>
      <header className="glass sticky top-0 z-30 border-x-0 border-t-0">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <a href={`${base}/`}>
            <Logo />
          </a>
          <a href={`${base}/`} className="flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-semibold text-white/80 hover:text-white">
            Make your own <ArrowRight className="size-3.5" />
          </a>
        </div>
      </header>
      <main className="relative mx-auto max-w-4xl px-4 py-8 sm:px-6">
        {state.loading ? (
          <div className="grid place-items-center py-24">
            <Loader2 className="size-6 animate-spin text-white/40" />
          </div>
        ) : state.error || !state.data ? (
          <div className="glass-panel mx-auto max-w-md rounded-3xl p-8 text-center">
            <AlertCircle className="mx-auto size-8 text-crimson" />
            <p className="mt-3 text-sm text-white/70">{state.error}</p>
          </div>
        ) : (
          <Notes data={state.data} />
        )}
      </main>
    </div>
  );
}

function Notes({ data }: { data: LoadedNotes }) {
  const n = data.notes;
  return (
    <div className="animate-rise space-y-6">
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="gold">Study notes</Badge>
          <Badge tone="done" icon={Lock}>
            Text only · audio never uploaded
          </Badge>
          {data.views !== undefined && (
            <Badge icon={Eye}>
              {data.views} view{data.views === 1 ? "" : "s"}
            </Badge>
          )}
        </div>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">{n.title}</h1>
        <p className="mt-2 text-sm text-white/45">
          {new Date(n.createdAt).toLocaleDateString(undefined, { dateStyle: "long" })} · {formatClock(n.durationSec)} recording
        </p>
        <button
          type="button"
          onClick={() => downloadText(toMarkdown({ ...n, createdAt: Date.parse(n.createdAt), segments: n.transcript ?? [], notes: { ...n, version: 1, suggestedTitle: n.title, stats: { words: 0, sentences: 0, readingMinutes: 0 } } }), `${fileSlug(n.title)}.md`, "text/markdown")}
          className="mt-4 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-4 py-2 text-sm font-semibold text-white/85 hover:bg-white/10"
        >
          <Download className="size-4" /> Download Markdown
        </button>
      </div>
      <StudyPanel notes={n} />
      {n.transcript && n.transcript.length > 0 && (
        <details className="glass-panel rounded-3xl p-5">
          <summary className="cursor-pointer text-sm font-semibold">Transcript ({n.transcript.length} lines)</summary>
          <div className="mt-4 space-y-2">
            {n.transcript.map((s, i) => (
              <p key={i} className="flex gap-3 text-sm leading-relaxed text-white/70">
                <span className="w-12 shrink-0 text-right font-mono text-[11px] text-white/35">{formatClock(s.start)}</span>
                {s.text}
              </p>
            ))}
          </div>
        </details>
      )}
    </div>
  );
}
