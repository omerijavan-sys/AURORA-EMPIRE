import { createClient } from "@supabase/supabase-js";

// Primegram's Supabase project. The anon key is public by design; every table is protected by Row-Level Security.
export const SUPABASE_URL = "https://nrtvvddlnreqskzqksss.supabase.co";
const ANON =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im5ydHZ2ZGRsbnJlcXNrenFrc3NzIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU2NDU5MzUsImV4cCI6MjExMTIyMTkzNX0.Z6MFpPUTTnoL_hRrHXL6rnyZqogyrz7YNLPTiwof9tA";

export const sb = createClient(SUPABASE_URL, ANON, {
  auth: { persistSession: true, autoRefreshToken: true, storageKey: "aurora-market-auth" },
});

/** Calls one of the market's Edge Functions with the signed-in user's token. Throws a friendly Error. */
export async function fn<T = any>(name: string, body: unknown): Promise<T> {
  const { data: s } = await sb.auth.getSession();
  const r = await fetch(`${SUPABASE_URL}/functions/v1/${name}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: ANON, Authorization: `Bearer ${s.session?.access_token ?? ANON}` },
    body: JSON.stringify(body),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || "Something went wrong. Please try again.");
  return j as T;
}

/** Turns database error codes into words people understand. */
export function nice(e: unknown): string {
  const m = e instanceof Error ? e.message : String((e as any)?.message ?? e);
  if (m.startsWith("SCAM_SHIELD:")) return m.slice(12).trim();
  const map: Record<string, string> = {
    NOT_ALLOWED: "You can't do that on this order.", NOT_DISPUTABLE: "This order can't be disputed now.", BAD_EVIDENCE: "Upload the evidence again.",
    INSUFFICIENT: "Not enough available balance (minimum KES 100).", BAD_PHONE: "Enter a Safaricom number like 0712 345 678.",
    ADMIN_ONLY: "Admins only.", AUTH_REQUIRED: "Please sign in first.", BAD_DOC: "Upload your document again.", NOT_PENDING: "Already settled.",
  };
  const code = m.split(":")[0].trim();
  if (code === "NOT_RELEASABLE") return "This order isn't waiting for delivery.";
  return map[code] ?? m;
}
