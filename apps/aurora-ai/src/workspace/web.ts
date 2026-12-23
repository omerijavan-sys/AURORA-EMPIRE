/**
 * Web pages, read without the browser agent.
 *  - Pages are read through Aurora Browser's page service (aurora-browser-page, already live): it fetches a public page and
 *    sends back its readable text and whether the page allows being shown in a frame. It never sends cookies or scripts.
 *  The terminal sandbox and the browser agent have their own clients: sandbox.ts and browser.ts.
 */
const BASE = import.meta.env.VITE_SUPABASE_URL;
const KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

export type PageInfo = { ok: boolean; error?: string; url: string; status?: number; title?: string; description?: string; siteName?: string; embeddable?: boolean; embedReason?: string; blocks?: { t: string; x: string }[]; text?: string; words?: number };

export async function pageInfo(url: string, signal?: AbortSignal): Promise<PageInfo> {
  const r = await fetch(`${BASE}/functions/v1/aurora-browser-page`, { method: "POST", signal, headers: { "Content-Type": "application/json", apikey: KEY }, body: JSON.stringify({ action: "info", url }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.ok === false) return { ok: false, url, error: j.error || `The page service said ${r.status}` };
  return j as PageInfo;
}

/** A page as text for Aurora (at most about 12,000 characters). */
export async function readPageText(url: string): Promise<string> {
  const p = await pageInfo(url);
  if (!p.ok) throw new Error(p.error || "Couldn't read that page.");
  const body = p.blocks?.length ? p.blocks.map((b) => b.t.startsWith("h") ? `\n## ${b.x}` : b.t === "li" ? `- ${b.x}` : b.x).join("\n") : p.text ?? "";
  return `Title: ${p.title || "(none)"}\nAddress: ${p.url}\n${p.description ? `Description: ${p.description}\n` : ""}\n${body}`.slice(0, 12000);
}
