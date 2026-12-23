import { supabase } from "@/integrations/supabase/client";

/**
 * Copies saved files into the project's terminal sandbox (aurora-ws-sandbox, action "sync"), so a running dev server sees
 * edits made in the editor. Best effort: when the sandbox isn't set up or isn't running, nothing happens. Aurora's own writes
 * are synced by the server.
 */
const BASE = import.meta.env.VITE_SUPABASE_URL;
const KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
let missing = false;
export async function syncToSandbox(project: string, files: { path: string; content: string | null }[]): Promise<void> {
  if (missing || !files.length) return;
  try {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token; if (!token) return;
    const r = await fetch(`${BASE}/functions/v1/aurora-ws-sandbox`, { method: "POST", headers: { "Content-Type": "application/json", apikey: KEY, Authorization: `Bearer ${token}` }, body: JSON.stringify({ action: "sync", project, files }) });
    if (r.status === 404) missing = true;
  } catch { /* offline or not set up */ }
}
