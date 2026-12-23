/**
 * Aurora Workspace's browser agent, on Browserbase (https://www.browserbase.com). Deploy with verify_jwt = false: the
 * person's Supabase session is checked here with Supabase Auth, and only Aurora AI Pro, Ultra and Max members and
 * Primegram admins may use it (_ai_studio_access), because every session runs on the owner's Browserbase bill.
 *
 * One hosted Chrome session per person and project (table ai_ws_browsers), reused from one step to the next: it is
 * created with keepAlive, so it stays open between requests, and released after 30 minutes (Browserbase's timeout) or
 * when the person presses Stop. Each person has one Browserbase context (ai_ws_browser_contexts), saved when a session
 * ends, so sites they signed in to stay signed in next time. Aurora never sees or keeps passwords: on a sign-in page or a
 * "prove you're human" check she stops and hands over (handoff), and the person types in the live view themselves.
 *
 *   status                          which keys the server has (yes or no, never the values) and the project's session
 *   test                            a real check, step by step: keys, project, context, a new session, its live view,
 *                                   CDP connect, open example.com, read its title, a screenshot; the test session is
 *                                   then released
 *   open {project}                  creates or reuses the session; answers its live view address (to embed in a frame)
 *   act {project, do, ...}          one step, over the Chrome DevTools Protocol:
 *                                     navigate {url} · back · forward · reload · click {selector | text} ·
 *                                     type {selector | text, value, enter?} · press {key} · scroll {dy} ·
 *                                     read (page text) · screenshot (a JPEG, base64) · state (where it is now)
 *                                   Every answer carries {url, title, handoff: "signin" | "captcha" | null, live}.
 *   live {project}                  fresh live view addresses (one per open tab)
 *   done {project}                  the person finished their part: clears the handoff and answers the page's state
 *   stop {project}                  releases the session (the context, with sign-ins, is saved)
 *
 * Secrets (Supabase, Edge Function secrets; never sent to the app or logged): BROWSERBASE_API_KEY, BROWSERBASE_PROJECT_ID.
 * Optional: BROWSERBASE_BASE_URL (default https://api.browserbase.com).
 * The session's connect address holds a signing key, so it stays in the database and never goes to the app.
 * Keep-alive sessions need a paid Browserbase plan (Hobby or higher); on the free plan "open" fails with Browserbase's
 * own message, shown as is.
 */
import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { attach, clickAt, evaluate, Fail, find, goodUrl, press, settle, sleep, stateOf, type Page } from "../_shared/aurora-ws-cdp.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json", "Cache-Control": "no-store" } });
const env = (k: string) => Deno.env.get(k) ?? "";
const BB = (env("BROWSERBASE_BASE_URL") || "https://api.browserbase.com").replace(/\/+$/, ""); // the same override as Browserbase's SDK
const SESSION_SECONDS = 1800;

// ---------------------------------------------------------------- Browserbase REST
async function bb(path: string, init: RequestInit & { timeoutMs?: number } = {}): Promise<unknown> {
  const method = init.method ?? "GET";
  let last: Fail | null = null;
  for (let i = 0; i < (method === "GET" ? 3 : 2); i++) {
    if (i) await sleep(700 * i);
    let r: Response;
    try {
      r = await fetch(`${BB}${path}`, { ...init, signal: AbortSignal.timeout(init.timeoutMs ?? 30000),
        headers: { "X-BB-API-Key": env("BROWSERBASE_API_KEY"), ...(init.body ? { "Content-Type": "application/json" } : {}), ...(init.headers ?? {}) } });
    } catch (e) { last = new Fail(502, `Couldn't reach Browserbase (${method} ${path}): ${e instanceof Error ? e.message : String(e)}`); if (method !== "GET") break; continue; }
    const text = await r.text();
    let body: unknown = null;
    try { body = text ? JSON.parse(text) : null; } catch { body = text; }
    if (r.ok) return body;
    const b = body as { message?: unknown; error?: unknown } | null;
    const why = typeof b === "object" && b ? String(b.message ?? b.error ?? text) : String(text);
    last = new Fail(r.status, `Browserbase ${method} ${path} answered ${r.status}: ${why.slice(0, 600) || r.statusText}`, { upstream: r.status });
    // a POST is retried only when Browserbase refused it for rate (nothing was made); a GET also on server errors
    if (!(r.status === 429 || (method === "GET" && r.status >= 500))) break;
  }
  throw last!;
}
type BbSession = { id: string; status: string; connectUrl?: string; keepAlive?: boolean; expiresAt?: string };
type LiveUrls = { debuggerFullscreenUrl: string; debuggerUrl: string; wsUrl: string; pages: { id: string; url: string; title: string; debuggerFullscreenUrl: string }[] };
const projectId = () => env("BROWSERBASE_PROJECT_ID");
async function getSession(id: string): Promise<BbSession | null> {
  try { return await bb(`/v1/sessions/${encodeURIComponent(id)}`) as BbSession; }
  catch (e) { if (e instanceof Fail && e.extra.upstream === 404) return null; throw e; }
}
const release = (id: string) => bb(`/v1/sessions/${encodeURIComponent(id)}`, { method: "POST", body: JSON.stringify({ projectId: projectId(), status: "REQUEST_RELEASE" }) });
const liveOf = async (id: string) => await bb(`/v1/sessions/${encodeURIComponent(id)}/debug`) as LiveUrls;
const noNavbar = (u: string) => u ? `${u}${u.includes("?") ? "&" : "?"}navbar=false` : u;

// ---------------------------------------------------------------- rows
type Row = { user_id: string; project_key: string; session_id: string | null; connect_url: string | null; status: string; last_url: string | null; handoff: "signin" | "captcha" | null; last_error: string | null; updated_at?: string };
async function rowOf(db: SupabaseClient, uid: string, key: string): Promise<Row> {
  const { data, error } = await db.from("ai_ws_browsers").select("*").eq("user_id", uid).eq("project_key", key).maybeSingle();
  if (error) throw new Fail(500, /does not exist|schema cache|42P01/i.test(`${error.code} ${error.message}`) ? "The browser table isn't there yet: apply the migration aurora_ai_workspace_runtime." : `Database: ${error.message}`);
  return (data as Row | null) ?? { user_id: uid, project_key: key, session_id: null, connect_url: null, status: "none", last_url: null, handoff: null, last_error: null };
}
async function save(db: SupabaseClient, row: Row, patch: Partial<Row>) {
  Object.assign(row, patch);
  const { updated_at: _u, ...rest } = row;
  const { error } = await db.from("ai_ws_browsers").upsert({ ...rest, updated_at: new Date().toISOString() }, { onConflict: "user_id,project_key" });
  if (error) console.error("ai_ws_browsers save", error.message);
}
async function contextFor(db: SupabaseClient, uid: string): Promise<string> {
  const { data } = await db.from("ai_ws_browser_contexts").select("context_id").eq("user_id", uid).maybeSingle();
  if (data?.context_id) return data.context_id as string;
  const c = await bb(`/v1/contexts`, { method: "POST", body: JSON.stringify({ projectId: projectId() }) }) as { id?: string };
  if (!c?.id) throw new Fail(502, "Browserbase made a context but sent back no id.");
  await db.from("ai_ws_browser_contexts").upsert({ user_id: uid, context_id: c.id });
  return c.id;
}
async function ensure(db: SupabaseClient, uid: string, row: Row): Promise<{ id: string; connectUrl: string; fresh: boolean }> {
  if (row.session_id && row.connect_url) {
    const s = await getSession(row.session_id);
    if (s && s.status === "RUNNING") return { id: s.id, connectUrl: row.connect_url, fresh: false };
  }
  // one context can't be written by two sessions at once: release this person's other open sessions first
  const { data: others } = await db.from("ai_ws_browsers").select("project_key,session_id").eq("user_id", uid).not("session_id", "is", null).neq("project_key", row.project_key);
  for (const o of others ?? []) {
    await release(o.session_id as string).catch(() => {});
    await db.from("ai_ws_browsers").update({ session_id: null, connect_url: null, status: "released", handoff: null }).eq("user_id", uid).eq("project_key", o.project_key);
  }
  const context = await contextFor(db, uid);
  const s = await bb(`/v1/sessions`, { method: "POST", timeoutMs: 45000, body: JSON.stringify({
    projectId: projectId(), keepAlive: true, timeout: SESSION_SECONDS,
    browserSettings: { context: { id: context, persist: true }, solveCaptchas: false, viewport: { width: 1280, height: 800 } },
    userMetadata: { app: "aurora-workspace", project: row.project_key.slice(0, 40) },
  }) }) as BbSession;
  if (!s?.id || !s.connectUrl) throw new Fail(502, "Browserbase made a session but sent back no connect address.");
  await save(db, row, { session_id: s.id, connect_url: s.connectUrl, status: "RUNNING", handoff: null, last_error: null });
  return { id: s.id, connectUrl: s.connectUrl, fresh: true };
}
async function liveFor(id: string, targetId?: string) {
  const l = await liveOf(id);
  const page = l.pages?.find((p) => p.id === targetId) ?? l.pages?.[l.pages.length - 1];
  return { live: noNavbar(page?.debuggerFullscreenUrl || l.debuggerFullscreenUrl), pages: (l.pages ?? []).map((p) => ({ id: p.id, url: p.url, title: p.title, live: noNavbar(p.debuggerFullscreenUrl) })) };
}

// ---------------------------------------------------------------- the server
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Send a request from Aurora Workspace." }, 405);
  // deno-lint-ignore no-explicit-any
  let body: any;
  try { body = await req.json(); } catch { return json({ error: "That request didn't arrive whole." }, 400); }
  const action = String(body?.action ?? "");
  const keys = { BROWSERBASE_API_KEY: !!env("BROWSERBASE_API_KEY"), BROWSERBASE_PROJECT_ID: !!env("BROWSERBASE_PROJECT_ID") };
  const configured = keys.BROWSERBASE_API_KEY && keys.BROWSERBASE_PROJECT_ID;

  const db = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  let uid: string | null = null;
  if (token.split(".").length === 3) {
    const { data: who } = await db.auth.getUser(token);
    const u = who?.user as { id: string; is_anonymous?: boolean } | undefined;
    if (u && !u.is_anonymous) uid = u.id;
  }
  if (action === "status" && !uid) return json({ provider: "browserbase", keys, configured, signedIn: false });
  if (!uid) return json({ error: "Sign in with your Primegram X account to use the browser agent.", signin: true }, 401);
  const { data: access, error: accErr } = await db.rpc("_ai_studio_access", { p_uid: uid });
  if (accErr) return json({ error: `Couldn't check your plan: ${accErr.message}` }, 500);
  if (!access?.ok) {
    if (action === "status") return json({ provider: "browserbase", keys, configured, signedIn: true, allowed: false, reason: access?.reason });
    return json({ error: access?.reason === "pro" ? "The browser agent comes with Aurora AI Pro, like asking Aurora in the Workspace." : "Your account can't use the browser agent right now.", upgrade: access?.reason === "pro" }, 403);
  }
  if (action !== "status" && !configured) {
    const missing = Object.entries(keys).filter(([, v]) => !v).map(([k]) => k).join(" and ");
    return json({ error: `The server has no ${missing}. Add ${missing.includes(" and ") ? "them" : "it"} in Supabase (Edge Functions, Secrets), not in Vercel, then try again.`, keys }, 503);
  }
  const key = String(body.project ?? "").slice(0, 80);
  if (!["status", "test"].includes(action) && !key) return json({ error: "Which project? (project is missing)" }, 400);

  let row: Row | null = null;
  let page: Page | null = null;
  try {
    row = key ? await rowOf(db, uid, key) : null;
    switch (action) {
      case "status": {
        let session: { id: string; status: string } | null = null;
        if (row?.session_id && configured) session = await getSession(row.session_id).then((s) => s ? { id: s.id, status: s.status } : { id: row!.session_id!, status: "gone" }).catch((e) => ({ id: row!.session_id!, status: `unknown: ${e.message}` }));
        const ctx = await db.from("ai_ws_browser_contexts").select("context_id").eq("user_id", uid).maybeSingle();
        return json({ provider: "browserbase", keys, configured, signedIn: true, allowed: true, session, context: ctx.data?.context_id ?? null,
          last_url: row?.last_url ?? null, handoff: row?.handoff ?? null, last_error: row?.last_error ?? null, updated_at: row?.updated_at ?? null });
      }
      case "open": case "live": {
        const s = await ensure(db, uid, row!);
        const l = await liveFor(s.id);
        return json({ session_id: s.id, fresh: s.fresh, ...l, url: row!.last_url, handoff: row!.handoff });
      }
      case "act": case "done": {
        const s = await ensure(db, uid, row!);
        page = await attach(s.connectUrl, row!.last_url);
        const doIt = action === "done" ? "state" : String(body.do ?? "");
        let extra: Record<string, unknown> = {};
        switch (doIt) {
          case "navigate": {
            let url = String(body.url ?? "").trim();
            if (url && !/^[a-z]+:\/\//i.test(url)) url = `https://${url}`;
            if (!goodUrl(url)) throw new Fail(400, `"${body.url ?? ""}" isn't a web address.`);
            await page.cdp.send("Page.enable", {}, page.sid).catch(() => {});
            const r = await page.cdp.send<{ errorText?: string }>("Page.navigate", { url }, page.sid, 30000);
            if (r.errorText) throw new Fail(502, `Chrome couldn't open ${url}: ${r.errorText}`);
            await settle(page); break;
          }
          case "back": case "forward": await evaluate(page, doIt === "back" ? "history.back()" : "history.forward()"); await settle(page); break;
          case "reload": await page.cdp.send("Page.reload", {}, page.sid); await settle(page); break;
          case "click": {
            const f = await find(page, String(body.selector ?? ""), String(body.text ?? ""));
            await clickAt(page, f.x, f.y); await sleep(500); await settle(page, 10000);
            extra = { clicked: f.label || f.tag }; break;
          }
          case "type": {
            const f = await find(page, String(body.selector ?? ""), String(body.text ?? ""));
            // Aurora never types passwords: that is the person's to do, in the live view
            if (f.password) { await save(db, row!, { handoff: "signin" }); throw new Fail(409, "That's a password box. It's the person's turn: they type it in the live browser, then press Done.", { handoff: "signin" }); }
            await clickAt(page, f.x, f.y);
            if (body.clear !== false) await evaluate(page, `(() => { const e = document.activeElement; if (e && "value" in e) { e.value = ""; e.dispatchEvent(new Event("input", { bubbles: true })); } else if (e && e.isContentEditable) e.textContent = ""; })()`);
            const value = String(body.value ?? "");
            if (value.length > 5000) throw new Fail(400, "That's too much to type at once (5,000 characters at most).");
            await page.cdp.send("Input.insertText", { text: value }, page.sid);
            if (body.enter) { await press(page, "Enter"); await sleep(500); await settle(page, 10000); }
            extra = { typed_into: f.label || f.tag }; break;
          }
          case "press": await press(page, String(body.key ?? "")); await sleep(300); await settle(page, 8000); break;
          case "scroll": await evaluate(page, `window.scrollBy(0, ${Math.max(-20000, Math.min(20000, Number(body.dy) || 600))})`); break;
          case "read": {
            const t = await evaluate<{ text: string; links: { t: string; h: string }[] }>(page, `({ text: (document.body ? document.body.innerText : "").slice(0, 20000), links: [...document.querySelectorAll("a[href]")].slice(0, 60).map((a) => ({ t: (a.innerText || "").trim().slice(0, 80), h: a.href })) })`);
            extra = { text: t.text, links: t.links }; break;
          }
          case "screenshot": {
            const shot = await page.cdp.send<{ data: string }>("Page.captureScreenshot", { format: "jpeg", quality: 55 }, page.sid, 30000);
            extra = { screenshot: shot.data, bytes: Math.round(shot.data.length * 0.75) }; break;
          }
          case "state": break;
          default: throw new Fail(400, `Unknown step "${doIt}".`);
        }
        const st = await stateOf(page);
        const handoff = action === "done" ? null : st.handoff;
        await save(db, row!, { last_url: st.url.slice(0, 2000), handoff, last_error: null, status: "RUNNING" });
        const l = await liveFor(s.id, page.targetId).catch(() => ({ live: "", pages: [] }));
        return json({ ok: true, session_id: s.id, ...st, handoff, ...l, ...extra,
          ...(action === "done" && st.handoff ? { note: `The page still looks like a ${st.handoff === "captcha" ? "check" : "sign-in"} page.` } : {}) });
      }
      case "stop": {
        if (row!.session_id) await release(row!.session_id).catch((e) => { if (!(e instanceof Fail && [400, 404, 409].includes(Number(e.extra.upstream)))) throw e; });
        await save(db, row!, { session_id: null, connect_url: null, status: "released", handoff: null });
        return json({ ok: true });
      }
      case "test": return json(await test(db, uid));
      default: return json({ error: `Unknown action "${action}".` }, 400);
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (row) await save(db, row, { last_error: msg.slice(0, 2000) });
    console.error(`aurora-ws-browser ${action}:`, msg);
    const status = e instanceof Fail ? e.status : 500;
    return json({ error: msg, ...(e instanceof Fail ? e.extra : {}) }, status >= 400 && status < 600 ? status : 500);
  } finally { page?.cdp.close(); }
});

// ---------------------------------------------------------------- Test connection
type Step = { name: string; ok: boolean; ms: number; detail: string };
async function test(db: SupabaseClient, uid: string): Promise<{ ok: boolean; steps: Step[] }> {
  const steps: Step[] = [];
  const step = async (name: string, fn: () => Promise<string>): Promise<boolean> => {
    const t = Date.now();
    try { steps.push({ name, ok: true, ms: Date.now() - t, detail: (await fn()).slice(0, 500) }); return true; }
    catch (e) { steps.push({ name, ok: false, ms: Date.now() - t, detail: (e instanceof Error ? e.message : String(e)).slice(0, 800) }); return false; }
  };
  const all = () => ({ ok: steps.every((s) => s.ok), steps });
  if (!await step("BROWSERBASE_API_KEY is set on the server", async () => { if (!env("BROWSERBASE_API_KEY")) throw new Error("Missing. Add it in Supabase, Edge Functions, Secrets."); return "yes"; })) return all();
  if (!await step("BROWSERBASE_PROJECT_ID is set on the server", async () => { if (!projectId()) throw new Error("Missing. Add it in Supabase, Edge Functions, Secrets."); return "yes"; })) return all();
  if (!await step("The key opens that project", async () => { const p = await bb(`/v1/projects/${encodeURIComponent(projectId())}`) as { name?: string; concurrency?: number }; return `${p.name ?? "project"}${p.concurrency ? `, ${p.concurrency} sessions at once` : ""}`; })) return all();
  await step("Your saved context (keeps sign-ins)", async () => `context ${await contextFor(db, uid)}`);
  let s: BbSession | null = null;
  // the test session uses no context, so it can't disturb the saved sign-ins
  if (!await step("Start a session that stays open between steps (keepAlive)", async () => {
    s = await bb(`/v1/sessions`, { method: "POST", timeoutMs: 45000, body: JSON.stringify({ projectId: projectId(), keepAlive: true, timeout: 120, browserSettings: { solveCaptchas: false }, userMetadata: { app: "aurora-workspace", test: "yes" } }) }) as BbSession;
    if (!s?.connectUrl) throw new Error("No connect address came back.");
    return `${s.id} (${s.status})`;
  })) return all();
  try {
    await step("Live view address", async () => { const l = await liveOf(s!.id); if (!l.debuggerFullscreenUrl) throw new Error("No live view address came back."); return new URL(l.debuggerFullscreenUrl).host; });
    let p: Page | null = null;
    if (await step("Connect over the DevTools protocol (CDP)", async () => { p = await attach(s!.connectUrl!); return `page ${p.targetId.slice(0, 8)}`; })) {
      try {
        await step("Open https://example.com", async () => { const r = await p!.cdp.send<{ errorText?: string }>("Page.navigate", { url: "https://example.com" }, p!.sid, 30000); if (r.errorText) throw new Error(r.errorText); await settle(p!); return "loaded"; });
        await step("Read the page", async () => { const t = await evaluate<string>(p!, "document.title + ' | ' + document.body.innerText.slice(0, 80)"); if (!/example/i.test(t)) throw new Error(`Read "${t}"`); return t; });
        await step("Take a screenshot", async () => { const sh = await p!.cdp.send<{ data: string }>("Page.captureScreenshot", { format: "jpeg", quality: 40 }, p!.sid, 30000); if (!sh.data) throw new Error("Empty screenshot."); return `${Math.round(sh.data.length * 0.75 / 1024)} KB`; });
        await step("Sign-in and check detection runs", async () => { const st = await stateOf(p!); return `handoff: ${st.handoff ?? "none"} on ${st.title}`; });
        p!.cdp.close(); p = null;
        await step("Reconnect to the same session (it stayed open)", async () => { await sleep(1000); const again = await attach(s!.connectUrl!); const t = await evaluate<string>(again, "location.href"); again.cdp.close(); if (!/example\.com/.test(t)) throw new Error(`The session came back on ${t}`); return "still on example.com"; });
      } finally { (p as Page | null)?.cdp.close(); }
    }
  } finally {
    await step("Release the test session", async () => { await release(s!.id); return "released"; });
  }
  return all();
}
