import { createClient } from "@supabase/supabase-js";
import { countingFetch, watchResources } from "./usage";

// Primegram Elite uses Primegram X's own backend: same accounts, posts and messages.
// The publishable key is public by design (the same one Aurora AI uses); data is guarded by row-level security.
const URL = import.meta.env.VITE_SUPABASE_URL || "https://nrtvvddlnreqskzqksss.supabase.co";
const KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || "sb_publishable_162c4qCCxAvlUjAXeczauw_ir2m2XwI";

export const supabase = createClient(URL, KEY, {
  auth: { persistSession: true, autoRefreshToken: true, storageKey: "primegram-elite-auth" },
  global: { fetch: countingFetch },
});
watchResources(new globalThis.URL(URL).host);
