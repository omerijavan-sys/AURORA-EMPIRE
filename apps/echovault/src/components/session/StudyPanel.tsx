"use client";

import { BookOpen, CheckSquare, Layers, ListChecks, Sparkles, Square, Star } from "lucide-react";
import { useState } from "react";
import type { ActionItem, Definition, Flashcard, KeyPoint } from "@/lib/notes/extract";
import { formatClock } from "@/lib/transcript";
import { Flashcards } from "./Flashcards";

export interface StudyData {
  tldr: string;
  summary: KeyPoint[];
  keyTakeaways: KeyPoint[];
  actionItems: ActionItem[];
  definitions: Definition[];
  flashcards: Flashcard[];
  keywords: string[];
}

type Tab = "summary" | "actions" | "definitions" | "cards";

export function StudyPanel({
  notes,
  onSeek,
  checked,
  onToggle,
}: {
  notes: StudyData;
  onSeek?: (sec: number) => void;
  checked?: number[];
  onToggle?: (i: number) => void;
}) {
  const [tab, setTab] = useState<Tab>("summary");
  const tabs: { id: Tab; label: string; icon: typeof Sparkles; count?: number }[] = [
    { id: "summary", label: "Summary", icon: Sparkles },
    { id: "actions", label: "Actions", icon: ListChecks, count: notes.actionItems.length },
    { id: "definitions", label: "Definitions", icon: BookOpen, count: notes.definitions.length },
    { id: "cards", label: "Flashcards", icon: Layers, count: notes.flashcards.length },
  ];

  const Time = ({ at }: { at: number }) =>
    onSeek ? (
      <button type="button" onClick={() => onSeek(at)} className="shrink-0 rounded-full border border-white/10 px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-white/40 hover:border-cyan/40 hover:text-cyan">
        {formatClock(at)}
      </button>
    ) : (
      <span className="shrink-0 font-mono text-[10px] tabular-nums text-white/30">{formatClock(at)}</span>
    );

  return (
    <div className="glass-panel rounded-3xl">
      <div className="flex gap-1 overflow-x-auto border-b border-white/5 p-2" role="tablist">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`flex shrink-0 items-center gap-1.5 rounded-full px-3 py-2 text-xs font-semibold transition ${tab === t.id ? "bg-white/10 text-white" : "text-white/50 hover:text-white"}`}
          >
            <t.icon className={`size-4 ${t.id === "cards" && tab === t.id ? "text-gold" : ""}`} />
            {t.label}
            {t.count !== undefined && <span className="rounded-full bg-white/10 px-1.5 text-[10px] tabular-nums text-white/60">{t.count}</span>}
          </button>
        ))}
      </div>

      <div className="p-5">
        {tab === "summary" && (
          <div className="space-y-5">
            {notes.tldr && (
              <div className="rounded-2xl border border-cyan/25 bg-cyan/5 p-4">
                <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-cyan">TL;DR</p>
                <p className="mt-1.5 text-sm leading-relaxed text-white/90">{notes.tldr}</p>
              </div>
            )}
            {notes.keyTakeaways.length > 0 && (
              <div>
                <p className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-gold">
                  <Star className="size-3.5 fill-gold" /> Key takeaways
                </p>
                <ul className="space-y-2">
                  {notes.keyTakeaways.map((k, i) => (
                    <li key={i} className="flex items-start gap-3 rounded-2xl border border-gold/20 bg-gold/5 p-3 text-sm leading-relaxed text-white/85">
                      <span className="flex-1">{k.text}</span>
                      <Time at={k.at} />
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {notes.summary.length > 0 && (
              <div>
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-white/45">Summary</p>
                <ul className="space-y-2">
                  {notes.summary.map((p, i) => (
                    <li key={i} className="flex items-start gap-3 text-sm leading-relaxed text-white/75">
                      <span className="mt-2 size-1.5 shrink-0 rounded-full bg-cyan" />
                      <span className="flex-1">{p.text}</span>
                      <Time at={p.at} />
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {notes.keywords.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {notes.keywords.map((k) => (
                  <span key={k} className="rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] text-white/65">
                    #{k.replace(/\s+/g, "-")}
                  </span>
                ))}
              </div>
            )}
            {!notes.tldr && !notes.summary.length && <p className="text-sm text-white/45">Not enough speech to summarise.</p>}
          </div>
        )}

        {tab === "actions" &&
          (notes.actionItems.length ? (
            <ul className="space-y-2">
              {notes.actionItems.map((a, i) => {
                const done = checked?.includes(i);
                return (
                  <li key={i} className={`flex items-start gap-3 rounded-2xl border border-white/5 bg-white/[0.03] p-3 ${done ? "opacity-50" : ""}`}>
                    <button type="button" disabled={!onToggle} onClick={() => onToggle?.(i)} className="mt-0.5 text-emerald disabled:text-white/40" aria-label={done ? "Mark as not done" : "Mark as done"}>
                      {done ? <CheckSquare className="size-4" /> : <Square className="size-4" />}
                    </button>
                    <div className="min-w-0 flex-1">
                      <p className={`text-sm leading-relaxed ${done ? "line-through" : "text-white/85"}`}>{a.text}</p>
                      {(a.owner || a.due) && (
                        <p className="mt-1 flex flex-wrap gap-1.5 text-[11px]">
                          {a.owner && <span className="rounded-full bg-white/5 px-2 py-0.5 text-white/60">👤 {a.owner}</span>}
                          {a.due && <span className="rounded-full bg-gold/10 px-2 py-0.5 text-gold">⏰ {a.due}</span>}
                        </p>
                      )}
                    </div>
                    <Time at={a.at} />
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-sm text-white/45">No action items found. Phrases like “we need to”, “don&apos;t forget” or “by Friday” become tasks here.</p>
          ))}

        {tab === "definitions" &&
          (notes.definitions.length ? (
            <dl className="space-y-3">
              {notes.definitions.map((d, i) => (
                <div key={i} className="rounded-2xl border border-white/5 bg-white/[0.03] p-3">
                  <dt className="flex items-center justify-between gap-2 text-sm font-semibold text-gold">
                    {d.term}
                    <Time at={d.at} />
                  </dt>
                  <dd className="mt-1 text-sm leading-relaxed text-white/75">{d.definition}</dd>
                </div>
              ))}
            </dl>
          ) : (
            <p className="text-sm text-white/45">No definitions found. Sentences like “X is a…”, “X refers to…” or “X means…” are picked up.</p>
          ))}

        {tab === "cards" && <Flashcards cards={notes.flashcards} />}
      </div>
    </div>
  );
}
