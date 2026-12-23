/**
 * aurora-ai-models: keeps Aurora AI's model list in step with the AI keys set on the server.
 * It asks each provider which models its key can reach (Claude, Gemini, Grok, OpenAI, OpenRouter, Nvidia, DeepSeek,
 * Groq) and saves the chat models to ai_models (via _ai_models_sync_save), grouped by provider. The keys never leave
 * the server; the app only ever sees model names, plans and credits.
 *
 * { action: "ping" }  from the app when it opens: starts a sync in the background if the last one is over 12 hours old.
 * { action: "sync" }  from an admin (their Primegram X session): syncs now and answers with what each provider gave.
 * { action: "test" }  from an admin: asks each model in the picker one short question now (through aurora-ai-chat) and
 *                     answers with the results; a ping also does this every 6 hours. Results go to ai_model_health.
 * verify_jwt = false (the ping comes before sign-in); the admin check is done by the database (ai_admin_model_providers).
 */
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { KEY_ENV, listProvider, PROVIDERS, type Provider, type ProviderResult } from "../_shared/aurora-ai-models.ts";

declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void } | undefined;

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
/** A provider's key, as aurora-ai-chat finds it (OpenAI may also be the older AI_API_KEY when it points at OpenAI). */
function keyOf(p: Provider): string | null {
  const k = KEY_ENV[p].map((n) => Deno.env.get(n)).find((v) => !!v);
  if (k) return k;
  if (p === "openai") { const own = Deno.env.get("AI_API_KEY"); return own && (Deno.env.get("AI_BASE_URL") ?? "https://api.openai.com/v1").includes("api.openai.com") ? own : null; }
  return null;
}

/** A provider's JSON, with a time limit. */
// deno-lint-ignore no-explicit-any
async function get(url: string, headers: Record<string, string>): Promise<any> {
  const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 20000);
  try {
    const r = await fetch(url, { headers, signal: ctrl.signal });
    if (!r.ok) { await r.body?.cancel().catch(() => {}); throw new Error(`${new URL(url).host} answered ${r.status}`); }
    return await r.json();
  } finally { clearTimeout(t); }
}

/** Reads every provider and saves what it gave. A provider that fails keeps its models as they were. */
async function sync(db: ReturnType<typeof createClient>): Promise<ProviderResult[]> {
  const results = await Promise.all(PROVIDERS.map(async (provider): Promise<ProviderResult> => {
    const key = keyOf(provider);
    if (!key) return { provider, has_key: false, ok: false, error: null, models: [] };
    try { return { provider, has_key: true, ok: true, error: null, models: await listProvider(provider, key, get) }; }
    catch (e) { return { provider, has_key: true, ok: false, error: (e instanceof Error ? e.message : String(e)).slice(0, 200), models: [] }; }
  }));
  for (const r of results) {
    const { error } = await db.rpc("_ai_models_sync_save", { p_provider: r.provider, p_has_key: r.has_key, p_ok: r.ok, p_error: r.error, p_models: r.models });
    if (error) console.error("model sync save failed:", r.provider, error.message);
  }
  const { error } = await db.rpc("_ai_models_sync_done");
  if (error) console.error("model sync done failed:", error.message);
  return results;
}

/** Asks aurora-ai-chat to test the picker's models (the ones with a place in it) and saves what it found. */
async function testModels(db: ReturnType<typeof createClient>): Promise<unknown> {
  const { data, error } = await db.from("ai_models").select("id").not("featured", "is", null).eq("enabled", true);
  if (error) throw new Error(error.message);
  const ids = (data ?? []).map((r: { id: string }) => r.id);
  if (!ids.length) return [];
  const r = await fetch(`${Deno.env.get("SUPABASE_URL")}/functions/v1/aurora-ai-chat`, {
    method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}` },
    body: JSON.stringify({ action: "health", models: ids }),
  });
  if (!r.ok) throw new Error(`aurora-ai-chat answered ${r.status}`);
  return (await r.json())?.results ?? [];
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Send a request from Aurora AI." }, 405);
  try {
    const body = await req.json().catch(() => ({})) as { action?: string };
    const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

    if (body.action === "sync" || body.action === "test") {
      // only an admin: the database checks the session's role
      const auth = req.headers.get("Authorization") ?? "";
      if (!/^Bearer [\w-]+\.[\w-]+\.[\w-]+$/.test(auth)) return json({ error: "Sign in as an admin." }, 401);
      const asUser = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
      const { error: notAdmin } = await asUser.rpc("ai_admin_model_providers");
      if (notAdmin) return json({ error: "Only Primegram X admins can do that." }, 403);
      if (body.action === "test") {
        const { data: may, error: claimErr } = await db.rpc("_ai_model_health_claim", { p_force: true });
        if (claimErr) throw new Error(claimErr.message);
        if (!may) return json({ error: "A test is already running. Try again in a minute." }, 429);
        return json({ ok: true, results: await testModels(db) });
      }
      const { data: claimed, error } = await db.rpc("_ai_models_sync_claim", { p_force: true });
      if (error) throw new Error(error.message);
      if (!claimed) return json({ error: "A model refresh is already running. Try again in a minute." }, 429);
      const results = await sync(db);
      return json({ ok: true, providers: results.map((r) => ({ provider: r.provider, has_key: r.has_key, ok: r.ok, error: r.error, models: r.models.length })) });
    }

    if (body.action === "ping") {
      const { data: claimed, error } = await db.rpc("_ai_models_sync_claim", { p_force: false });
      if (error) throw new Error(error.message);
      // the lists every 12 hours, then a test of the picker's models every 6 hours
      const { data: testNow } = await db.rpc("_ai_model_health_claim", { p_force: false });
      if (!claimed && !testNow) return json({ started: false });
      const job = (async () => {
        if (claimed) await sync(db);
        if (testNow) await testModels(db);
      })().catch((e) => console.error("model sync or test failed:", e instanceof Error ? e.message : e));
      if (typeof EdgeRuntime !== "undefined") EdgeRuntime.waitUntil(job); else await job;
      return json({ started: true });
    }
    return json({ error: "Unknown action." }, 400);
  } catch (e) {
    console.error("aurora-ai-models:", e instanceof Error ? e.message : e);
    return json({ error: "Aurora AI's model list is unavailable right now." }, 500);
  }
});
