/**
 * Aurora AI connectors (Composio). Deploy with verify_jwt = false: the person's Supabase session is checked here with
 * Supabase Auth, as aurora-ai-chat does.
 *
 * From the app (Authorization: the person's Primegram X session):
 *   { action: "list" }                         every app with this person's state; brings it up to date with Composio
 *   { action: "connect", toolkit, return_to }  checks the plan limit (Free: 2 apps), then a Composio Connect Link to open
 *   { action: "disconnect", toolkit }          deletes this person's Composio account for that app only
 *   { action: "confirm", id } / { action: "cancel", id }   a write action Aurora prepared in chat
 * From aurora-ai-chat (Authorization: this project's service role key, { internal: true, user }):
 *   { action: "tools" }                        the tools of the person's usable apps (OpenAI function format)
 *   { action: "run", tool, arguments }         runs a READ tool for the person; write tools are refused here
 *   { action: "propose", tool, arguments }     saves a write tool call as a pending action for the person to confirm
 *
 * The Composio user id is the person's Supabase user id. COMPOSIO_API_KEY is a Supabase secret: it is only read here,
 * never logged, and never sent to the app. Composio errors are logged without keys or tokens (clean()).
 */
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { Composio } from "npm:@composio/core@0.36.0";
import { clean, isAuthError, plainSchema, stateOf, summaryOf, TOOLKITS, toolInfo, toolkitOf } from "../_shared/aurora-ai-connectors.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json", "Cache-Control": "no-store" } });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SLUG = /^[a-z0-9_]{2,40}$/;
const TOOL = /^[A-Z0-9_]{3,80}$/;
/** Where Composio sends people back after they sign in to the app (with ?status=success|failed added). */
const RETURN_OK = /^(https:\/\/(www\.)?auroraprime\.co\.ke\/|https:\/\/aurora-empire\.vercel\.app\/|https?:\/\/localhost(:\d{2,5})?\/)/;
const DEFAULT_RETURN = "https://auroraprime.co.ke/ai/";

const apiKey = () => Deno.env.get("COMPOSIO_API_KEY") ?? "";
let client: Composio | null = null;
const composio = () => client ??= new Composio({ apiKey: apiKey(), allowTracking: false, disableVersionCheck: true });
const timeout = (ms = 20000) => ({ signal: AbortSignal.timeout(ms) });

/** A friendly error for the person; the details go to the log without keys or tokens. */
function failed(what: string, e: unknown, status = 502) {
  const code = (e as { status?: number })?.status;
  console.error(`composio ${what} failed:`, code ?? "", (e as Error)?.constructor?.name ?? "", clean(e));
  return json({ error: code === 401 || code === 403 ? "Connectors aren't set up right on the server yet. Try again later." : "Couldn't reach the app service just now. Please try again in a moment." }, status);
}

/** Which Composio auth config to link each app with: the project's own (first one listed), else a Composio-managed one. */
const authConfigs = new Map<string, string>();
async function authConfigFor(slug: string): Promise<string> {
  const known = authConfigs.get(slug);
  if (known) return known;
  // deno-lint-ignore no-explicit-any
  const list: any = await composio().authConfigs.list({ toolkit: slug }, timeout());
  // deno-lint-ignore no-explicit-any
  let id: string | undefined = (list?.items ?? []).find((c: any) => !c.isDisabled)?.id;
  if (!id) {
    // deno-lint-ignore no-explicit-any
    const made: any = await composio().authConfigs.create(slug, { type: "use_composio_managed_auth", name: `Aurora AI ${toolkitOf(slug)?.name ?? slug}` }, timeout());
    id = made?.id;
  }
  if (!id) throw new Error(`No auth config for ${slug}`);
  authConfigs.set(slug, id);
  return id;
}

/** This person's Composio accounts (optionally for one app), only theirs: listed by their user id. */
// deno-lint-ignore no-explicit-any
async function accountsOf(uid: string, slugs: string[]): Promise<any[]> {
  const out = [];
  let cursor: string | undefined;
  for (let page = 0; page < 5; page++) {
    // deno-lint-ignore no-explicit-any
    const r: any = await composio().connectedAccounts.list({ userIds: [uid], toolkitSlugs: slugs, limit: 100, ...(cursor ? { cursor } : {}) }, timeout());
    out.push(...(r?.items ?? []));
    cursor = r?.nextCursor ?? undefined;
    if (!cursor) break;
  }
  return out;
}
/** One state per app: active beats waiting beats needs-reconnect; the newest of each. */
// deno-lint-ignore no-explicit-any
function bestPerApp(items: any[]) {
  const rank = { active: 3, pending: 2, reconnect: 1 } as const;
  const best = new Map<string, { toolkit: string; account_id: string; status: "active" | "pending" | "reconnect"; at: string }>();
  for (const it of items) {
    const slug = String(it?.toolkit?.slug ?? "").toLowerCase(), st = stateOf(String(it?.status ?? ""));
    if (!toolkitOf(slug) || !st || it?.isDisabled) continue;
    const cur = best.get(slug), at = String(it.updatedAt ?? it.createdAt ?? "");
    if (!cur || rank[st] > rank[cur.status] || (rank[st] === rank[cur.status] && at > cur.at)) best.set(slug, { toolkit: slug, account_id: String(it.id), status: st, at });
  }
  return [...best.values()].map(({ at: _at, ...x }) => x);
}

/** Tool definitions, read once an hour per server instance. A slug Composio doesn't know is left out, never guessed. */
const schemas = new Map<string, { name: string; description: string; parameters: Record<string, unknown>; at: number }>();
async function toolDefs(slugs: string[]) {
  const now = Date.now();
  const missing = slugs.filter((s) => !schemas.has(s) || now - schemas.get(s)!.at > 3600000);
  if (missing.length) {
    // deno-lint-ignore no-explicit-any
    const save = (t: any) => { if (t?.slug) schemas.set(t.slug, { name: t.slug, description: String(t.description ?? t.name ?? t.slug).slice(0, 1000), parameters: plainSchema(t.inputParameters ?? { type: "object", properties: {} }), at: now }); };
    try {
      // deno-lint-ignore no-explicit-any
      const got: any = await composio().tools.getRawComposioTools({ tools: missing }, undefined, timeout());
      for (const t of got ?? []) save(t);
    } catch (e) {
      // one bad slug can fail the whole list: fetch them one by one instead
      console.error("composio tool list failed, trying one by one:", clean(e));
      // deno-lint-ignore no-explicit-any
      await Promise.allSettled(missing.map(async (s) => save(await composio().tools.getRawComposioToolBySlug(s, undefined, timeout()) as any)));
    }
  }
  return slugs.map((s) => schemas.get(s)).filter((x): x is NonNullable<typeof x> => !!x);
}

/** Runs a Composio tool for the person. Returns the data as text (cut to fit a chat), or why it didn't work. */
async function runTool(admin: ReturnType<typeof createClient>, uid: string, tool: string, args: Record<string, unknown>, toolkit: string) {
  try {
    // deno-lint-ignore no-explicit-any
    const r: any = await composio().tools.execute(tool, { userId: uid, arguments: args, dangerouslySkipVersionCheck: true }, timeout(30000));
    if (r?.successful) return { ok: true as const, data: JSON.stringify(r.data ?? {}).slice(0, 12000) };
    const why = clean(r?.error ?? "The app didn't say why");
    console.error("composio tool failed:", tool, why);
    if (isAuthError(String(r?.error ?? ""))) { await admin.rpc("_ai_connector_mark", { p_user: uid, p_toolkit: toolkit, p_status: "reconnect", p_error: why }); return { ok: false as const, reconnect: true, error: `${toolkitOf(toolkit)?.name} needs to be reconnected.` }; }
    return { ok: false as const, error: why };
  } catch (e) {
    const msg = clean(e), status = (e as { status?: number })?.status;
    console.error("composio tool error:", tool, status ?? "", (e as Error)?.constructor?.name ?? "", msg);
    if (status === 401 && /connected|account|auth/i.test(msg) || isAuthError(msg) || /ConnectedAccount/i.test((e as Error)?.constructor?.name ?? "")) {
      await admin.rpc("_ai_connector_mark", { p_user: uid, p_toolkit: toolkit, p_status: "reconnect", p_error: msg });
      return { ok: false as const, reconnect: true, error: `${toolkitOf(toolkit)?.name} needs to be reconnected.` };
    }
    return { ok: false as const, error: "The app didn't answer just now." };
  }
}

type Apps = { plan: string; admin: boolean; limit: number | null; count: number; apps: { toolkit: string; status: string; usable: boolean; account_id: string | null }[] };
async function appsOf(admin: ReturnType<typeof createClient>, uid: string): Promise<Apps> {
  const { data, error } = await admin.rpc("_ai_connectors_of", { p_user: uid });
  if (error) throw new Error(error.message);
  return data as Apps;
}
const usable = (a: Apps, slug: string) => a.apps.some((x) => x.toolkit === slug && x.usable);

/** What the Connectors page shows. */
function view(a: Apps, configured: boolean, synced: boolean) {
  return {
    configured, synced, plan: a.plan, admin: a.admin, limit: a.limit, count: a.apps.filter((x) => x.status !== "pending").length,
    apps: TOOLKITS.map((t) => {
      const mine = a.apps.find((x) => x.toolkit === t.slug);
      const status = !mine ? "not_connected" : mine.status === "active" ? "connected" : mine.status;
      return { slug: t.slug, name: t.name, description: t.description, note: t.note ?? null, can_write: t.write.length > 0, status, usable: !!mine?.usable };
    }),
  };
}

function timingSafeEqual(a: string, b: string) {
  if (!a || a.length !== b.length) return false;
  let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Send a request from Aurora AI." }, 405);
  try {
    const raw = await req.text();
    if (raw.length > 200_000) return json({ error: "That request is too big." }, 413);
    // deno-lint-ignore no-explicit-any
    let body: any;
    try { body = JSON.parse(raw); } catch { return json({ error: "That request didn't arrive whole." }, 400); }
    const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, service, { auth: { persistSession: false } });
    const auth = req.headers.get("Authorization") ?? "";
    const action = String(body?.action ?? "");

    // ---------------------------------------------------------------- from aurora-ai-chat
    if (body?.internal === true) {
      if (!timingSafeEqual(auth.replace(/^Bearer /, ""), service)) return json({ error: "Not allowed." }, 403);
      const uid = String(body.user ?? "");
      if (!UUID.test(uid)) return json({ error: "Bad user." }, 400);
      if (!apiKey()) return json({ error: "Connectors aren't switched on." }, 503);
      const a = await appsOf(admin, uid);
      if (action === "tools") {
        const on = TOOLKITS.filter((t) => usable(a, t.slug));
        const defs = await toolDefs(on.flatMap((t) => [...t.read, ...t.write]));
        return json({ apps: a.apps, plan: a.plan, tools: defs.map((d) => ({ name: d.name, description: d.description, parameters: d.parameters, write: !!toolInfo(d.name)?.write, toolkit: toolInfo(d.name)?.toolkit.slug })) });
      }
      const tool = String(body.tool ?? ""), info = TOOL.test(tool) ? toolInfo(tool) : null;
      const args = body.arguments && typeof body.arguments === "object" && !Array.isArray(body.arguments) ? body.arguments : {};
      if (!info) return json({ ok: false, error: "Aurora can't use that tool." }, 400);
      if (!usable(a, info.toolkit.slug)) return json({ ok: false, error: `${info.toolkit.name} isn't connected.`, not_connected: true }, 409);
      if (action === "run") {
        if (info.write) return json({ ok: false, error: "That needs the person's confirmation first." }, 400);
        return json(await runTool(admin, uid, tool, args, info.toolkit.slug));
      }
      if (action === "propose") {
        if (!info.write) return json({ ok: false, error: "Not a write tool." }, 400);
        const summary = summaryOf(tool, args);
        const { data: id, error } = await admin.rpc("_ai_connector_action_new", { p_user: uid, p_toolkit: info.toolkit.slug, p_tool: tool, p_args: args, p_summary: summary });
        if (error) { console.error("action save failed:", error.message); return json({ ok: false, error: "Couldn't prepare that action." }, 503); }
        return json({ ok: true, action: { id, toolkit: info.toolkit.slug, app: info.toolkit.name, tool, summary, arguments: args } });
      }
      return json({ error: "Unknown action." }, 400);
    }

    // ---------------------------------------------------------------- from the app
    const session = /^Bearer [\w-]+\.[\w-]+\.[\w-]+$/.test(auth) ? auth.slice(7) : null;
    if (!session) return json({ error: "Sign in with your Primegram X account to use connectors.", signin: true }, 401);
    const { data: who, error: whoErr } = await admin.auth.getUser(session);
    const user = who?.user as { id: string; is_anonymous?: boolean } | undefined;
    if (whoErr || !user || user.is_anonymous) return json({ error: "Sign in with your Primegram X account again.", signin: true }, 401);
    const uid = user.id;
    const configured = !!apiKey();

    if (action === "list") {
      let synced = false;
      if (configured) {
        try {
          const items = bestPerApp(await accountsOf(uid, TOOLKITS.map((t) => t.slug)));
          const { error } = await admin.rpc("_ai_connector_sync", { p_user: uid, p_items: items });
          if (error) console.error("connector sync failed:", error.message); else synced = true;
        } catch (e) { console.error("composio list failed:", (e as { status?: number })?.status ?? "", clean(e)); }
      }
      return json(view(await appsOf(admin, uid), configured, synced));
    }

    if (!configured) return json({ error: "Connectors aren't switched on yet. Try again later." }, 503);
    const slug = String(body?.toolkit ?? "");
    const t = SLUG.test(slug) ? toolkitOf(slug) : undefined;

    if (action === "connect") {
      if (!t) return json({ error: "That app isn't available." }, 400);
      const { data: st, error } = await admin.rpc("_ai_connector_start", { p_user: uid, p_toolkit: slug });
      if (error) { console.error("connector start failed:", error.message); return json({ error: "Aurora is unavailable right now. Try again soon." }, 503); }
      if (!st?.ok) {
        if (st?.reason === "limit") return json({ error: `The Free plan includes ${st.limit} connected apps. Upgrade your plan to connect more, or disconnect one first.`, upgrade: true, limit: st.limit, plan: st.plan }, 403);
        return json({ error: "Sign in with your Primegram X account again.", signin: true }, 401);
      }
      let existing;
      try { existing = await accountsOf(uid, [slug]); } catch (e) { return failed("list", e); }
      if (existing.some((x) => x?.status === "ACTIVE" && !x?.isDisabled)) {
        await admin.rpc("_ai_connector_sync", { p_user: uid, p_items: bestPerApp(await accountsOf(uid, TOOLKITS.map((k) => k.slug)).catch(() => existing)) });
        return json({ already: true, ...view(await appsOf(admin, uid), true, true) });
      }
      // links that expired or never finished are replaced by the new one
      await Promise.allSettled(existing.map((x) => composio().connectedAccounts.delete(String(x.id), timeout())));
      const back = typeof body.return_to === "string" && RETURN_OK.test(body.return_to) ? body.return_to.split(/[?#]/)[0] : DEFAULT_RETURN;
      try {
        const ac = await authConfigFor(slug);
        // deno-lint-ignore no-explicit-any
        const link: any = await composio().connectedAccounts.link(uid, ac, { callbackUrl: `${back}?connectors=return&toolkit=${slug}` }, timeout());
        if (!link?.redirectUrl || !/^https:\/\//.test(link.redirectUrl)) throw new Error("No link came back");
        return json({ url: link.redirectUrl });
      } catch (e) {
        await admin.rpc("_ai_connector_remove", { p_user: uid, p_toolkit: slug });
        return failed("connect", e);
      }
    }

    if (action === "disconnect") {
      if (!t) return json({ error: "That app isn't available." }, 400);
      let mine;
      try { mine = await accountsOf(uid, [slug]); } catch (e) { return failed("list", e); }
      for (const x of mine) {
        try { await composio().connectedAccounts.delete(String(x.id), timeout()); }
        catch (e) { if ((e as { status?: number })?.status !== 404) return failed("disconnect", e); }
      }
      await admin.rpc("_ai_connector_remove", { p_user: uid, p_toolkit: slug });
      return json(view(await appsOf(admin, uid), true, true));
    }

    if (action === "confirm" || action === "cancel") {
      const id = String(body?.id ?? "");
      if (!UUID.test(id)) return json({ error: "That action isn't here any more." }, 400);
      if (action === "cancel") {
        const { data } = await admin.rpc("_ai_connector_action_finish", { p_user: uid, p_id: id, p_status: "cancelled", p_result: "" });
        return json({ ok: !!data, status: data ? "cancelled" : "gone" });
      }
      const { data: act, error } = await admin.rpc("_ai_connector_action_claim", { p_user: uid, p_id: id });
      if (error) { console.error("action claim failed:", error.message); return json({ error: "Aurora is unavailable right now. Try again soon." }, 503); }
      if (!act) return json({ error: "This action was already handled, or it waited more than 30 minutes. Ask Aurora again." }, 409);
      const info = toolInfo(String(act.tool));
      const finish = async (status: "done" | "failed", result: string) => { await admin.rpc("_ai_connector_action_finish", { p_user: uid, p_id: id, p_status: status, p_result: result }); };
      if (!info?.write) { await finish("failed", "Not allowed"); return json({ error: "Aurora can't do that." }, 400); }
      if (!usable(await appsOf(admin, uid), info.toolkit.slug)) { await finish("failed", "Not connected"); return json({ error: `Connect ${info.toolkit.name} again first.`, reconnect: true }, 409); }
      const r = await runTool(admin, uid, String(act.tool), act.arguments ?? {}, info.toolkit.slug);
      if (!r.ok) { await finish("failed", r.error); return json({ ok: false, error: `It didn't go through: ${r.error}`, reconnect: "reconnect" in r && r.reconnect }, 502); }
      await finish("done", act.summary);
      return json({ ok: true, summary: act.summary, app: info.toolkit.name });
    }

    return json({ error: "Unknown action." }, 400);
  } catch (e) {
    console.error("aurora ai connectors error:", clean(e));
    return json({ error: "Aurora is unavailable right now. Try again soon." }, 500);
  }
});
