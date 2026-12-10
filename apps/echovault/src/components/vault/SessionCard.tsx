"use client";

import { AlertCircle, CheckCircle2, Cloud, FileAudio, Globe, Loader2, Mic } from "lucide-react";
import { relativeDate } from "@/lib/download";
import { formatClock } from "@/lib/transcript";
import { snippet, type Session } from "@/lib/vault/types";

export function SessionCard({ session: s, query = "", onOpen }: { session: Session; query?: string; onOpen: () => void }) {
  const Icon = s.source === "recording" ? Mic : s.source === "synced" ? Cloud : FileAudio;
  const match = query ? snippet(s, query) : null;
  return (
    <button type="button" onClick={onOpen} className="glass-panel group flex w-full items-start gap-3 rounded-3xl p-4 text-left transition hover:!border-white/20 active:scale-[0.99]">
      <span className="grid size-11 shrink-0 place-items-center rounded-2xl border border-white/10 bg-white/5 text-white/70 group-hover:text-white">
        <Icon className="size-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2">
          <span className="truncate text-sm font-semibold">{s.title}</span>
          {s.share && <Globe className="size-3.5 shrink-0 text-gold" aria-label="Shared" />}
        </span>
        <span className="mt-0.5 block text-xs text-white/45">
          {relativeDate(s.createdAt)} · {formatClock(s.durationSec)}
          {s.notes ? ` · ${s.notes.stats.words.toLocaleString()} words` : ""}
        </span>
        {match ? (
          <span className="mt-2 line-clamp-2 block text-xs leading-relaxed text-white/60">{highlight(match, query)}</span>
        ) : s.notes?.tldr ? (
          <span className="mt-2 line-clamp-2 block text-xs leading-relaxed text-white/55">{s.notes.tldr}</span>
        ) : null}
      </span>
      <Status session={s} />
    </button>
  );
}

function Status({ session: s }: { session: Session }) {
  if (s.status === "transcribing")
    return (
      <span className="flex shrink-0 items-center gap-1 text-[11px] font-semibold text-cyan">
        <Loader2 className="size-3.5 animate-spin" />
        {Math.round((s.progress ?? 0) * 100)}%
      </span>
    );
  if (s.status === "error") return <AlertCircle className="size-4 shrink-0 text-crimson" aria-label="Transcription failed" />;
  if (s.status === "done") return <CheckCircle2 className="size-4 shrink-0 text-emerald" aria-label="Transcribed" />;
  return <span className="shrink-0 text-[11px] text-white/40">Not transcribed</span>;
}

function highlight(text: string, query: string) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return text;
  const re = new RegExp(`(${words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`, "gi");
  return text.split(re).map((part, i) =>
    i % 2 ? (
      <mark key={i} className="rounded bg-gold/25 px-0.5 text-gold">
        {part}
      </mark>
    ) : (
      part
    ),
  );
}
