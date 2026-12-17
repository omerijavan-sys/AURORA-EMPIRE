import { createClient } from "@supabase/supabase-js";

// Primegram's Supabase project. The anon key is public by design; every table is protected by Row-Level Security.
export const SUPABASE_URL = "https://nrtvvddlnreqskzqksss.supabase.co";
const ANON =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im5ydHZ2ZGRsbnJlcXNrenFrc3NzIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU2NDU5MzUsImV4cCI6MjExMTIyMTkzNX0.Z6MFpPUTTnoL_hRrHXL6rnyZqogyrz7YNLPTiwof9tA";

export const sb = createClient(SUPABASE_URL, ANON, {
  auth: { persistSession: true, autoRefreshToken: true, storageKey: "hypecraft-auth" },
});

/** Calls one of the store's Edge Functions with the signed-in user's token. Throws a friendly Error. */
export async function fn<T = any>(name: string, body: unknown): Promise<T> {
  const { data: s } = await sb.auth.getSession();
  let r: Response;
  try {
    r = await fetch(`${SUPABASE_URL}/functions/v1/${name}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: ANON, Authorization: `Bearer ${s.session?.access_token ?? ANON}` },
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error("You're offline. Check your connection and try again.");
  }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || "Something went wrong. Please try again.");
  return j as T;
}

/* ---------- Sign in with Primegram (Google included) ----------
 * Primegram's sign-in page only returns to Aurora AI (/ai/). Aurora AI then sends the person back here with a Primegram
 * key in the address fragment (#ae-account=…, never sent to a server), which bz-session trades for a normal session.
 * The same key is what the AURORA EMPIRE home page uses, so being signed in there signs you in here too. */
const AI = "https://auroraprime.co.ke/ai/";
const SITE_KEY = "ae:account"; // shared with the home page and Aurora Bar (signin.js)
const OUT_KEY = "hypecraft-signed-out";
export const IN_APP = /HypeCraftAndroid\//.test(navigator.userAgent);

type Account = { token: string; profile: Record<string, unknown>; expires_at: string };
const validAccount = (a: any): Account | null =>
  a && typeof a.token === "string" && /^[A-Za-z0-9_-]{20,100}$/.test(a.token) && a.profile && typeof a.profile === "object" && Date.parse(a.expires_at) > Date.now() ? a : null;

/** Google sign-in through Primegram's own Supabase Google provider; it returns straight to this page with a normal session.
 * The Android app still opens the browser route, because Google refuses app web views. */
export async function signInWithPrimegram() {
  try { localStorage.removeItem(OUT_KEY); } catch { /* private mode */ }
  if (!IN_APP) {
    const { error } = await sb.auth.signInWithOAuth({ provider: "google", options: { redirectTo: `${location.origin}/hypecraft/` } });
    if (error) throw error;
    return;
  }
  const url = new URL(AI);
  url.searchParams.set("return", "hypecraft-app");
  url.searchParams.set("from", location.origin);
  location.assign(url.toString());
}

/** Reads a key handed back in the address, keeps it for the whole site, and clears it from the address at once. */
export function takeHandedKey(): Account | null {
  const MARK = "#ae-account=";
  if (!location.hash.startsWith(MARK)) return null;
  let got: Account | null = null;
  try {
    const b = location.hash.slice(MARK.length).replace(/-/g, "+").replace(/_/g, "/");
    got = validAccount(JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(b), (c) => c.charCodeAt(0)))));
  } catch { /* a damaged link */ }
  history.replaceState(null, "", location.pathname); // also drops the app's ?signin=1
  if (got) {
    try {
      localStorage.setItem(SITE_KEY, JSON.stringify(got));
      localStorage.removeItem(OUT_KEY);
    } catch { /* private mode */ }
  }
  return got;
}

/** The Primegram key this site already holds (from the home page, Aurora Bar or an earlier sign-in), unless the person signed out here. */
export function siteKey(): Account | null {
  try {
    if (localStorage.getItem(OUT_KEY)) return null;
    return validAccount(JSON.parse(localStorage.getItem(SITE_KEY) || "null"));
  } catch { return null; }
}

/** Trades a Primegram key for a session. Throws a friendly Error. */
export async function sessionFromKey(a: Account) {
  const got = await fn<{ access_token: string; refresh_token: string }>("bz-session", { token: a.token });
  const { error } = await sb.auth.setSession(got);
  if (error) throw new Error(error.message);
}

export async function signOut() {
  try { localStorage.setItem(OUT_KEY, "1"); } catch { /* private mode */ }
  await sb.auth.signOut();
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
