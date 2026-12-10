// One-click exports: Markdown for notes apps (Obsidian, Notion, GitHub) and JSON for anything else.

import { formatClock, type Segment } from "../transcript.ts";
import type { StudyNotes } from "./extract.ts";

export interface ExportInput {
  title: string;
  createdAt: number;
  durationSec: number;
  segments: Segment[];
  notes?: StudyNotes;
}

export function toMarkdown(s: ExportInput, opts: { transcript?: boolean } = {}): string {
  const n = s.notes;
  const lines: string[] = [`# ${s.title}`, "", `_${new Date(s.createdAt).toISOString().slice(0, 16).replace("T", " ")} UTC · ${formatClock(s.durationSec)} · made with EchoVault (on-device)_`, ""];
  if (n?.tldr) lines.push(`> **TL;DR** ${n.tldr}`, "");
  if (n?.keywords.length) lines.push(`**Keywords:** ${n.keywords.join(", ")}`, "");
  if (n?.summary.length) lines.push("## Summary", "", ...n.summary.map((p) => `- ${p.text} _(${formatClock(p.at)})_`), "");
  if (n?.keyTakeaways.length) lines.push("## Key takeaways", "", ...n.keyTakeaways.map((p) => `- ⭐ ${p.text}`), "");
  if (n?.actionItems.length) {
    lines.push("## Action items", "");
    for (const a of n.actionItems) {
      const meta = [a.owner && `owner: ${a.owner}`, a.due && `due: ${a.due}`].filter(Boolean).join(", ");
      lines.push(`- [ ] ${a.text}${meta ? ` _(${meta})_` : ""}`);
    }
    lines.push("");
  }
  if (n?.definitions.length) lines.push("## Key definitions", "", ...n.definitions.map((d) => `- **${d.term}**: ${d.definition}`), "");
  if (n?.flashcards.length) {
    lines.push("## Flashcards", "");
    n.flashcards.forEach((c, i) => lines.push(`${i + 1}. **Q:** ${c.front}  `, `   **A:** ${c.back}`));
    lines.push("");
  }
  if (opts.transcript !== false && s.segments.length) {
    lines.push("## Transcript", "", ...s.segments.map((x) => `**[${formatClock(x.start)}]** ${x.text.trim()}  `), "");
  }
  return `${lines.join("\n").trimEnd()}\n`;
}

export function toJson(s: ExportInput): string {
  return JSON.stringify(
    {
      format: "echovault.session",
      version: 1,
      title: s.title,
      createdAt: new Date(s.createdAt).toISOString(),
      durationSec: Math.round(s.durationSec * 10) / 10,
      notes: s.notes ?? null,
      transcript: s.segments,
    },
    null,
    2,
  );
}

/** "Lecture: Neural Nets!" → "lecture-neural-nets". */
export function fileSlug(title: string): string {
  return (
    title
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^\w\s-]/g, "")
      .trim()
      .replace(/[\s_]+/g, "-")
      .replace(/-+/g, "-")
      .slice(0, 60) || "echovault-note"
  );
}
