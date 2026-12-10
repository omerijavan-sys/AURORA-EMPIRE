// Vault search: every word of every query must appear in the title, OCR text, merchant, parties, tags or kind.
// Runs on the in-memory (decrypted) mirror, so results update on every keystroke.

import type { DocRecord } from "./types.ts";

export type KindFilter = "all" | "receipt" | "contract" | "general";

function haystack(d: DocRecord): string {
  const parts = [d.title, d.text, d.kind, ...(d.tags ?? [])];
  const i = d.insights;
  if (i?.kind === "receipt") parts.push(i.merchant ?? "", i.category, i.invoiceNumber ?? "", i.paymentMethod ?? "", i.docType, i.total !== null ? String(i.total) : "");
  if (i?.kind === "contract") parts.push(i.title ?? "", ...i.parties, i.docType, ...i.redFlags.map((f) => f.title));
  return parts.join(" \n ").toLowerCase();
}

export function searchDocs(docs: DocRecord[], query: string, kind: KindFilter = "all"): DocRecord[] {
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
  return docs
    .filter((d) => kind === "all" || d.kind === kind)
    .filter((d) => {
      if (!terms.length) return true;
      const h = haystack(d);
      return terms.every((t) => h.includes(t));
    })
    .sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned) || b.createdAt - a.createdAt);
}

/** A short excerpt of the text around the first match, for the result card. */
export function snippet(text: string, query: string, radius = 60): string {
  const flat = text.replace(/\s+/g, " ").trim();
  const t = query.toLowerCase().split(/\s+/).find(Boolean);
  if (!t) return flat.slice(0, radius * 2);
  const i = flat.toLowerCase().indexOf(t);
  if (i < 0) return flat.slice(0, radius * 2);
  const start = Math.max(0, i - radius);
  return (start > 0 ? "…" : "") + flat.slice(start, i + t.length + radius) + (i + t.length + radius < flat.length ? "…" : "");
}
