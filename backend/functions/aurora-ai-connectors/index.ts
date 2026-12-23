/**
 * Aurora AI connectors (Composio). Deploy with verify_jwt = false: the person's Supabase session is checked here with
 * Supabase Auth, as aurora-ai-chat does.
 *
 * From the app (Authorization: the person's Primegram X session):
 *   { action: "list" }                         the featured apps and every app this person linked, with their state;
 *                                              brings it up to date with Composio
 *   { action: "catalog", search?, cursor? }    Composio's whole catalog, 40 apps a page, searchable, with how each connects
 *   { action: "connect", toolkit, return_to }  any app in the catalog: checks the plan limit (Free: 10 apps), then a Composio
 *                                              Connect Link to open (apps with no sign-in are switched on at once)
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
import { clean, howToConnect, isAuthError, KEY_SCHEMES, nameOf, plainSchema, readOnlyByTags, SELF_OAUTH, stateOf, summaryOf, TOOLKITS, toolInfo, toolkitOf, type How } from "../_shared/aurora-ai-connectors.ts";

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

// ---------------------------------------------------------------- Composio's catalog
// deno-lint-ignore no-explicit-any
const rawApi = () => (composio() as any).getClient();
type Kit = { slug: string; name: string; description: string; logo: string | null; categories: string[]; how: How; schemes: string[]; managed: string[]; noAuth: boolean };

/** The project's own auth configs (one per app it set up, enabled ones only), read every 10 minutes. */
let own: { at: number; ids: Map<string, string> } | null = null;
async function ownConfigs(): Promise<Map<string, string>> {
  if (own && Date.now() - own.at < 600000) return own.ids;
  const ids = new Map<string, string>();
  let cursor: string | undefined;
  for (let page = 0; page < 5; page++) {
    // deno-lint-ignore no-explicit-any
    const r: any = await composio().authConfigs.list({ limit: 200, ...(cursor ? { cursor } : {}) }, timeout());
    for (const c of r?.items ?? []) {
      const slug = String(c?.toolkit?.slug ?? "").toLowerCase();
      if (slug && c?.id && c.status !== "DISABLED" && !c.isDisabled && !ids.has(slug)) ids.set(slug, String(c.id));
    }
    cursor = r?.nextCursor ?? undefined;
    if (!cursor) break;
  }
  own = { at: Date.now(), ids };
  return ids;
}

// deno-lint-ignore no-explicit-any
function kitOf(it: any, mine: Map<string, string>): Kit {
  const slug = String(it?.slug ?? "").toLowerCase();
  const schemes: string[] = (it?.auth_schemes ?? it?.authSchemes ?? []).map(String);
  const managed: string[] = (it?.composio_managed_auth_schemes ?? it?.composioManagedAuthSchemes ?? []).map(String);
  const noAuth = !!(it?.no_auth ?? it?.noAuth);
  const logo = String(it?.meta?.logo ?? "");
  return {
    slug, name: String(it?.name ?? slug).slice(0, 80), description: String(it?.meta?.description ?? "").replace(/\s+/g, " ").trim().slice(0, 220),
    logo: /^https:\/\/[^\s"'<>]{4,290}$/.test(logo) ? logo : null,
    // deno-lint-ignore no-explicit-any
    categories: (it?.meta?.categories ?? []).map((c: any) => String(c?.name ?? "")).filter(Boolean).slice(0, 3),
    how: howToConnect({ noAuth, schemes, managed, own: mine.has(slug) }), schemes, managed, noAuth,
  };
}

/** One app from the catalog (read every 6 hours per server instance), or null when Composio doesn't have it. */
const kits = new Map<string, { kit: Kit | null; at: number }>();
async function kit(slug: string): Promise<Kit | null> {
  const hit = kits.get(slug);
  if (hit && Date.now() - hit.at < 6 * 3600000) return hit.kit;
  const mine = await ownConfigs();
  // deno-lint-ignore no-explicit-any
  const r: any = await rawApi().toolkits.retrieveMulti({ toolkits: [slug] }, timeout());
  // deno-lint-ignore no-explicit-any
  const it = (r?.items ?? []).find((x: any) => String(x?.slug ?? "").toLowerCase() === slug && x?.type !== "custom");
  const k = it ? kitOf(it, mine) : null;
  kits.set(slug, { kit: k, at: Date.now() });
  return k;
}

/** Which Composio auth config to link each app with: the project's own, else Composio's managed one, else a new one with no developer credentials (the person enters their own key, or the app registers itself). */
const authConfigs = new Map<string, string>();
async function authConfigFor(k: Kit): Promise<string> {
  const known = authConfigs.get(k.slug) ?? (await ownConfigs()).get(k.slug);
  if (known) { authConfigs.set(k.slug, known); return known; }
  // deno-lint-ignore no-explicit-any
  let made: any;
  const name = `Aurora AI ${k.name}`.slice(0, 60);
  if (k.managed.length) made = await composio().authConfigs.create(k.slug, { type: "use_composio_managed_auth", name }, timeout());
  else {
    const scheme = k.schemes.find((x) => SELF_OAUTH.includes(x)) ?? k.schemes.find((x) => KEY_SCHEMES.includes(x));
    if (!scheme) throw new NotAvailable();
    made = await composio().authConfigs.create(k.slug, { type: "use_custom_auth", authScheme: scheme as never, name, credentials: {} }, timeout());
  }
  if (!made?.id) throw new Error(`No auth config for ${k.slug}`);
  authConfigs.set(k.slug, made.id);
  if (own) own.ids.set(k.slug, made.id);
  return made.id;
}
class NotAvailable extends Error {}

/** This person's Composio accounts (optionally for one app), only theirs: listed by their user id. */
// deno-lint-ignore no-explicit-any
async function accountsOf(uid: string, slugs: string[]): Promise<any[]> {
  const out = [];
  let cursor: string | undefined;
  for (let page = 0; page < 5; page++) {
    // deno-lint-ignore no-explicit-any
    const r: any = await composio().connectedAccounts.list({ userIds: [uid], ...(slugs.length ? { toolkitSlugs: slugs } : {}), limit: 100, ...(cursor ? { cursor } : {}) }, timeout());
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
    if (!/^[a-z0-9_]{2,40}$/.test(slug) || !st || it?.isDisabled) continue;
    const cur = best.get(slug), at = String(it.updatedAt ?? it.createdAt ?? "");
    if (!cur || rank[st] > rank[cur.status] || (rank[st] === rank[cur.status] && at > cur.at)) best.set(slug, { toolkit: slug, account_id: String(it.id), status: st, at });
  }
  return [...best.values()].map(({ at: _at, ...x }) => x);
}

/**
 * Tool definitions, read once an hour per server instance. A slug Composio doesn't know is left out, never guessed.
 * Each keeps its app and whether it writes: for the featured seven from the hand-made lists, for any other app from
 * Composio's read-only hint (anything not marked read-only counts as a write).
 */
type Def = { name: string; label: string; description: string; parameters: Record<string, unknown>; toolkit: string; write: boolean; at: number };
const schemas = new Map<string, Def>();
// deno-lint-ignore no-explicit-any
function saveDef(t: any, now = Date.now()): Def | null {
  if (!t?.slug) return null;
  const slug = String(t.slug), featured = toolInfo(slug);
  const toolkit = featured?.toolkit.slug ?? String(t?.toolkit?.slug ?? "").toLowerCase();
  if (!/^[a-z0-9_]{2,40}$/.test(toolkit)) return null;
  // a featured app's tool that isn't on its hand-made list is never used
  if (!featured && toolkitOf(toolkit)) return null;
  const d: Def = {
    name: slug, label: String(t.name ?? slug).slice(0, 80), description: String(t.description ?? t.name ?? slug).slice(0, 1000),
    parameters: plainSchema(t.inputParameters ?? { type: "object", properties: {} }), toolkit,
    write: featured ? featured.write : !readOnlyByTags(t.tags), at: now,
  };
  schemas.set(slug, d);
  return d;
}
async function toolDefs(slugs: string[]) {
  const now = Date.now();
  const missing = slugs.filter((s) => !schemas.has(s) || now - schemas.get(s)!.at > 3600000);
  if (missing.length) {
    try {
      // deno-lint-ignore no-explicit-any
      const got: any = await composio().tools.getRawComposioTools({ tools: missing }, undefined, timeout());
      for (const t of got ?? []) saveDef(t, now);
    } catch (e) {
      // one bad slug can fail the whole list: fetch them one by one instead
      console.error("composio tool list failed, trying one by one:", clean(e));
      // deno-lint-ignore no-explicit-any
      await Promise.allSettled(missing.map(async (s) => saveDef(await composio().tools.getRawComposioToolBySlug(s, undefined, timeout()) as any, now)));
    }
  }
  return slugs.map((s) => schemas.get(s)).filter((x): x is Def => !!x);
}
/** The tools of an app outside the featured seven: Composio's important ones (or its first ones), at most 15. */
const kitTools = new Map<string, { names: string[]; at: number }>();
async function toolsOfKit(slug: string): Promise<Def[]> {
  const hit = kitTools.get(slug);
  if (hit && Date.now() - hit.at < 3600000) return hit.names.map((n) => schemas.get(n)).filter((x): x is Def => !!x);
  // deno-lint-ignore no-explicit-any
  let got: any[] = [];
  try { got = await composio().tools.getRawComposioTools({ toolkits: [slug], important: true, limit: 15 }, undefined, timeout()) as never; } catch (e) { console.error("composio tools of", slug, "failed:", clean(e)); }
  if (!got?.length) got = await composio().tools.getRawComposioTools({ toolkits: [slug], limit: 15 }, undefined, timeout()) as never;
  const defs = (got ?? []).slice(0, 15).map((t) => saveDef(t)).filter((d): d is Def => !!d && d.toolkit === slug);
  kitTools.set(slug, { names: defs.map((d) => d.name), at: Date.now() });
  return defs;
}
/** Which app a tool belongs to and whether it writes, or null when Aurora may not use it. */
async function toolMeta(tool: string): Promise<Def | null> {
  const known = schemas.get(tool);
  if (known) return known;
  const featured = toolInfo(tool);
  if (featured) return (await toolDefs([tool]))[0] ?? null;
  // deno-lint-ignore no-explicit-any
  try { return saveDef(await composio().tools.getRawComposioToolBySlug(tool, undefined, timeout()) as any); } catch { return null; }
}

/** Runs a Composio tool for the person. Returns the data as text (cut to fit a chat), or why it didn't work. */
async function runTool(admin: ReturnType<typeof createClient>, uid: string, tool: string, args: Record<string, unknown>, toolkit: string) {
  try {
    // deno-lint-ignore no-explicit-any
    const r: any = await composio().tools.execute(tool, { userId: uid, arguments: args, dangerouslySkipVersionCheck: true }, timeout(30000));
    if (r?.successful) return { ok: true as const, data: JSON.stringify(r.data ?? {}).slice(0, 12000) };
    const why = clean(r?.error ?? "The app didn't say why");
    console.error("composio tool failed:", tool, why);
    if (isAuthError(String(r?.error ?? ""))) { await admin.rpc("_ai_connector_mark", { p_user: uid, p_toolkit: toolkit, p_status: "reconnect", p_error: why }); return { ok: false as const, reconnect: true, error: `${nameOf(toolkit)} needs to be reconnected.` }; }
    return { ok: false as const, error: why };
  } catch (e) {
    const msg = clean(e), status = (e as { status?: number })?.status;
    console.error("composio tool error:", tool, status ?? "", (e as Error)?.constructor?.name ?? "", msg);
    if (status === 401 && /connected|account|auth/i.test(msg) || isAuthError(msg) || /ConnectedAccount/i.test((e as Error)?.constructor?.name ?? "")) {
      await admin.rpc("_ai_connector_mark", { p_user: uid, p_toolkit: toolkit, p_status: "reconnect", p_error: msg });
      return { ok: false as const, reconnect: true, error: `${nameOf(toolkit)} needs to be reconnected.` };
    }
    return { ok: false as const, error: "The app didn't answer just now." };
  }
}

type App = { toolkit: string; status: string; usable: boolean; account_id: string | null; name: string | null; logo: string | null; no_auth: boolean };
type Apps = { plan: string; admin: boolean; limit: number | null; count: number; apps: App[] };
async function appsOf(admin: ReturnType<typeof createClient>, uid: string): Promise<Apps> {
  const { data, error } = await admin.rpc("_ai_connectors_of", { p_user: uid });
  if (error) throw new Error(error.message);
  return data as Apps;
}
const usable = (a: Apps, slug: string) => a.apps.some((x) => x.toolkit === slug && x.usable);

const stateFor = (mine?: App) => !mine ? "not_connected" : mine.status === "active" ? "connected" : mine.status;
/** What the Connectors page shows: the featured apps, then every other app this person linked. */
function view(a: Apps, configured: boolean, synced: boolean) {
  const featured = TOOLKITS.map((t) => {
    const mine = a.apps.find((x) => x.toolkit === t.slug);
    return { slug: t.slug, name: t.name, description: t.description, note: t.note ?? null, logo: mine?.logo ?? null, featured: true, how: "signin", can_write: t.write.length > 0, status: stateFor(mine), usable: !!mine?.usable };
  });
  const others = a.apps.filter((x) => !toolkitOf(x.toolkit)).map((x) => ({
    slug: x.toolkit, name: nameOf(x.toolkit, x.name), description: "", note: x.no_auth ? "Needs no sign-in." : null, logo: x.logo, featured: false,
    how: x.no_auth ? "none" : "signin", can_write: true, status: stateFor(x), usable: x.usable,
  }));
  return { configured, synced, plan: a.plan, admin: a.admin, limit: a.limit, count: a.apps.filter((x) => x.status !== "pending").length, apps: [...featured, ...others] };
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
        const on = a.apps.filter((x) => x.usable);
        const featured = TOOLKITS.filter((t) => on.some((x) => x.toolkit === t.slug));
        const defs = await toolDefs(featured.flatMap((t) => [...t.read, ...t.write]));
        const more = await Promise.allSettled(on.filter((x) => !toolkitOf(x.toolkit)).map((x) => toolsOfKit(x.toolkit)));
        for (const m of more) if (m.status === "fulfilled") defs.push(...m.value);
        const names = new Map(on.map((x) => [x.toolkit, nameOf(x.toolkit, x.name)]));
        // providers take up to 128 tools; keep well under that
        return json({ apps: a.apps, plan: a.plan, tools: defs.slice(0, 100).map((d) => ({ name: d.name, description: d.description, parameters: d.parameters, write: d.write, toolkit: d.toolkit, app: names.get(d.toolkit) ?? nameOf(d.toolkit) })) });
      }
      const tool = String(body.tool ?? ""), meta = TOOL.test(tool) ? await toolMeta(tool) : null;
      const args = body.arguments && typeof body.arguments === "object" && !Array.isArray(body.arguments) ? body.arguments : {};
      if (!meta) return json({ ok: false, error: "Aurora can't use that tool." }, 400);
      const mine = a.apps.find((x) => x.toolkit === meta.toolkit), app = nameOf(meta.toolkit, mine?.name);
      if (!mine?.usable) return json({ ok: false, error: `${app} isn't connected.`, not_connected: true }, 409);
      if (action === "run") {
        if (meta.write) return json({ ok: false, error: "That needs the person's confirmation first." }, 400);
        return json(await runTool(admin, uid, tool, args, meta.toolkit));
      }
      if (action === "propose") {
        if (!meta.write) return json({ ok: false, error: "Not a write tool." }, 400);
        const summary = summaryOf(tool, args, { name: meta.label, app });
        const { data: id, error } = await admin.rpc("_ai_connector_action_new", { p_user: uid, p_toolkit: meta.toolkit, p_tool: tool, p_args: args, p_summary: summary });
        if (error) { console.error("action save failed:", error.message); return json({ ok: false, error: "Couldn't prepare that action." }, 503); }
        return json({ ok: true, action: { id, toolkit: meta.toolkit, app, tool, summary, arguments: args } });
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
          const items = bestPerApp(await accountsOf(uid, []));
          const { error } = await admin.rpc("_ai_connector_sync", { p_user: uid, p_items: items });
          if (error) console.error("connector sync failed:", error.message); else synced = true;
        } catch (e) { console.error("composio list failed:", (e as { status?: number })?.status ?? "", clean(e)); }
      }
      return json(view(await appsOf(admin, uid), configured, synced));
    }

    if (!configured) return json({ error: "Connectors aren't switched on yet. Try again later." }, 503);

    if (action === "catalog") {
      const search = typeof body.search === "string" ? body.search.replace(/[^\p{L}\p{N} ._&+-]/gu, " ").replace(/\s+/g, " ").trim().slice(0, 60) : "";
      const cursor = typeof body.cursor === "string" && /^[A-Za-z0-9+/=_-]{1,200}$/.test(body.cursor) ? body.cursor : undefined;
      try {
        const [mine, page] = await Promise.all([
          ownConfigs(),
          // deno-lint-ignore no-explicit-any
          rawApi().toolkits.list({ limit: 40, sort_by: "usage", type: "native", ...(search ? { search } : {}), ...(cursor ? { cursor } : {}) }, timeout()) as Promise<any>,
        ]);
        const a = await appsOf(admin, uid);
        // deno-lint-ignore no-explicit-any
        const items = (page?.items ?? []).filter((it: any) => it?.slug && it?.type !== "custom" && !it?.is_local_toolkit).map((it: unknown) => {
          const k = kitOf(it, mine), x = a.apps.find((y) => y.toolkit === k.slug);
          kits.set(k.slug, { kit: k, at: Date.now() });
          return { slug: k.slug, name: k.name, description: k.description, logo: k.logo, categories: k.categories, how: k.how, featured: !!toolkitOf(k.slug), status: stateFor(x), usable: !!x?.usable };
        });
        return json({ items, next: page?.next_cursor ?? null, total: typeof page?.total_items === "number" ? page.total_items : null });
      } catch (e) { return failed("catalog", e); }
    }

    const slug = String(body?.toolkit ?? "");
    if ((action === "connect" || action === "disconnect") && !SLUG.test(slug)) return json({ error: "That app isn't available." }, 400);

    if (action === "connect") {
      let k: Kit | null;
      try { k = toolkitOf(slug) ? { slug, name: toolkitOf(slug)!.name, description: "", logo: null, categories: [], how: "signin", schemes: [], managed: ["OAUTH2"], noAuth: false } : await kit(slug); }
      catch (e) { return failed("catalog", e); }
      if (toolkitOf(slug)) { try { const full = await kit(slug); if (full) k = { ...full, how: "signin", managed: full.managed.length ? full.managed : ["OAUTH2"] }; } catch { /* the featured app still links */ } }
      if (!k) return json({ error: "That app isn't available." }, 400);
      if (k.how === "unavailable") return json({ error: `${k.name} can't be connected from Aurora AI yet.`, unavailable: true }, 409);
      const { data: st, error } = await admin.rpc("_ai_connector_start", { p_user: uid, p_toolkit: slug, p_name: k.name, p_logo: k.logo, p_no_auth: k.how === "none" });
      if (error) { console.error("connector start failed:", error.message); return json({ error: "Aurora is unavailable right now. Try again soon." }, 503); }
      if (!st?.ok) {
        if (st?.reason === "limit") return json({ error: `The Free plan includes ${st.limit} connected apps. Upgrade your plan to connect more, or disconnect one first.`, upgrade: true, limit: st.limit, plan: st.plan }, 403);
        return json({ error: "Sign in with your Primegram X account again.", signin: true }, 401);
      }
      // an app with no sign-in is ready now
      if (k.how === "none") return json({ already: true, ...view(await appsOf(admin, uid), true, true) });
      let existing;
      try { existing = await accountsOf(uid, [slug]); } catch (e) { return failed("list", e); }
      if (existing.some((x) => x?.status === "ACTIVE" && !x?.isDisabled)) {
        await admin.rpc("_ai_connector_sync", { p_user: uid, p_items: bestPerApp(await accountsOf(uid, []).catch(() => existing)) });
        return json({ already: true, ...view(await appsOf(admin, uid), true, true) });
      }
      // links that expired or never finished are replaced by the new one
      await Promise.allSettled(existing.map((x) => composio().connectedAccounts.delete(String(x.id), timeout())));
      const back = typeof body.return_to === "string" && RETURN_OK.test(body.return_to) ? body.return_to.split(/[?#]/)[0] : DEFAULT_RETURN;
      try {
        const ac = await authConfigFor(k);
        // deno-lint-ignore no-explicit-any
        const link: any = await composio().connectedAccounts.link(uid, ac, { callbackUrl: `${back}?connectors=return&toolkit=${slug}` }, timeout());
        if (!link?.redirectUrl || !/^https:\/\//.test(link.redirectUrl)) throw new Error("No link came back");
        return json({ url: link.redirectUrl, key: k.how === "key" });
      } catch (e) {
        await admin.rpc("_ai_connector_remove", { p_user: uid, p_toolkit: slug });
        if (e instanceof NotAvailable) return json({ error: `${k.name} can't be connected from Aurora AI yet.`, unavailable: true }, 409);
        const code = (e as { status?: number })?.status;
        // Composio refused this app's sign-in (not the key): say so plainly instead of "try again"
        if (code === 400 || code === 422 || code === 501) { console.error("composio connect refused:", slug, code, clean(e)); return json({ error: `${k.name} can't be connected from Aurora AI yet.`, unavailable: true }, 409); }
        return failed("connect", e);
      }
    }

    if (action === "disconnect") {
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
      const meta = await toolMeta(String(act.tool));
      const finish = async (status: "done" | "failed", result: string) => { await admin.rpc("_ai_connector_action_finish", { p_user: uid, p_id: id, p_status: status, p_result: result }); };
      if (!meta?.write || meta.toolkit !== act.toolkit) { await finish("failed", "Not allowed"); return json({ error: "Aurora can't do that." }, 400); }
      const a = await appsOf(admin, uid), app = nameOf(meta.toolkit, a.apps.find((x) => x.toolkit === meta.toolkit)?.name);
      if (!usable(a, meta.toolkit)) { await finish("failed", "Not connected"); return json({ error: `Connect ${app} again first.`, reconnect: true }, 409); }
      const r = await runTool(admin, uid, String(act.tool), act.arguments ?? {}, meta.toolkit);
      if (!r.ok) { await finish("failed", r.error); return json({ ok: false, error: `It didn't go through: ${r.error}`, reconnect: "reconnect" in r && r.reconnect }, 502); }
      await finish("done", act.summary);
      return json({ ok: true, summary: act.summary, app });
    }

    return json({ error: "Unknown action." }, 400);
  } catch (e) {
    console.error("aurora ai connectors error:", clean(e));
    return json({ error: "Aurora is unavailable right now. Try again soon." }, 500);
  }
});
