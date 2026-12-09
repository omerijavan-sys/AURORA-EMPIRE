import { AuthClient } from "@supabase/auth-js";
import { PostgrestClient } from "@supabase/postgrest-js";
import { countingFetch, watchResources } from "./usage";

// Primegram Elite uses Primegram X's own backend: same accounts, posts and messages.
// The publishable key is public by design (the same one Aurora AI uses); data is guarded by row-level security.
const URL = import.meta.env.VITE_SUPABASE_URL || "https://nrtvvddlnreqskzqksss.supabase.co";
const KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || "sb_publishable_162c4qCCxAvlUjAXeczauw_ir2m2XwI";

/*
 * Only the two parts of the Supabase library Elite uses: sign-in (auth-js) and data (postgrest-js).
 * The full library also carries live connections, storage and server-function tools: about 80 KB Elite never runs.
 * They are wired the way the full library wires them.
 */
const auth = new AuthClient({
  url: `${URL}/auth/v1`,
  headers: { Authorization: `Bearer ${KEY}`, apikey: KEY },
  storageKey: "primegram-elite-auth",
  autoRefreshToken: true,
  persistSession: true,
  detectSessionInUrl: false, // Elite's #/routes are not sign-in links
  fetch: countingFetch,
});

/** Adds the signed-in person's token (or the public key) to every data request. */
const authedFetch: typeof fetch = async (input, init) => {
  const { data } = await auth.getSession();
  const headers = new Headers(init?.headers);
  if (!headers.has("apikey")) headers.set("apikey", KEY);
  if (!headers.has("Authorization")) headers.set("Authorization", `Bearer ${data.session?.access_token ?? KEY}`);
  return countingFetch(input, { ...init, headers });
};

const rest = new PostgrestClient<any>(`${URL}/rest/v1`, { fetch: authedFetch });

export const supabase = {
  auth,
  from: (table: string) => rest.from(table),
  rpc: (fn: string, args?: Record<string, unknown>) => rest.rpc(fn, args),
};

/** Upload to a Supabase storage bucket (Primegram X's fallback when its own upload server can't be used). */
export async function storageUpload(bucket: string, path: string, file: Blob, contentType: string) {
  const enc = path.split("/").map(encodeURIComponent).join("/");
  const res = await authedFetch(`${URL}/storage/v1/object/${bucket}/${enc}`, {
    method: "POST",
    headers: { "Content-Type": contentType, "cache-control": "max-age=31536000", "x-upsert": "false" },
    body: file,
  });
  if (!res.ok) { const j = await res.json().catch(() => ({})); throw new Error(j.message || j.error || `Upload failed (${res.status})`); }
  return `${URL}/storage/v1/object/public/${bucket}/${enc}`;
}

watchResources(new globalThis.URL(URL).host);
