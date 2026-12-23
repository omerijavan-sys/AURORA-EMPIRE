/**
 * Aurora Workspace's terminal sandbox (phase 3). Not deployed yet.
 *
 * Phase 3 will run a person's project in an isolated E2B sandbox (one per person and project, with time limits), stream
 * the output of commands such as `npm install`, `npm run dev`, `npm run build`, `python main.py` and `pip install`, and
 * give the Preview tab the address of the running app. Nothing of that runs here yet: for now this only answers
 * whether the server has its key, so the Workspace's Terminal tab can say so honestly instead of showing made-up output.
 *
 * Secrets (Supabase, Edge Function secrets): E2B_API_KEY. Deploy with verify_jwt = true.
 */
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json", "Cache-Control": "no-store" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Send a request from Aurora Workspace." }, 405);
  let body: Record<string, unknown> = {};
  try { body = await req.json(); } catch { return json({ error: "That request didn't arrive whole." }, 400); }
  const configured = !!Deno.env.get("E2B_API_KEY");
  if (body.action === "status") {
    return json({ configured, provider: "e2b", message: configured ? "The sandbox key is set. Running commands arrives with phase 3." : "The server has no E2B_API_KEY yet." });
  }
  // run, stop, restart, logs, preview_url: phase 3
  return json({ error: "Running commands isn't built yet (phase 3 of Aurora Workspace).", configured, phase: 3 }, 501);
});
