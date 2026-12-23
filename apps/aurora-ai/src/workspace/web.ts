/**
 * Web pages and the sandbox, as far as phase 1 goes.
 *  - Pages are read through Aurora Browser's page service (aurora-browser-page, already live): it fetches a public page and
 *    sends back its readable text and whether the page allows being shown in a frame. It never sends cookies or scripts.
 *  - The terminal sandbox (aurora-ws-sandbox, phase 3) is only asked whether it is set up.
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

export type SandboxStatus = { state: "unknown" | "missing" | "no-key" | "ready" | "offline"; provider?: string; message?: string };
/** Whether the terminal sandbox is deployed and has its key. Never pretends: anything else is "not set up". */
export async function sandboxStatus(token: string | null): Promise<SandboxStatus> {
  try {
    const r = await fetch(`${BASE}/functions/v1/aurora-ws-sandbox`, { method: "POST", headers: { "Content-Type": "application/json", apikey: KEY, ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify({ action: "status" }) });
    if (r.status === 404) return { state: "missing" };
    const j = await r.json().catch(() => ({}));
    if (!r.ok) return { state: "missing", message: j.error };
    return j.configured ? { state: "ready", provider: j.provider } : { state: "no-key", provider: j.provider, message: j.message };
  } catch { return { state: "offline" }; }
}
