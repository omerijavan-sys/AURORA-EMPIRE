// aurora-ws-browser end to end: a stand-in Browserbase API (this file) whose sessions connect to a real local headless
// Chrome, so every step really drives a page. Supabase is stood in for by ws_fakes/supabase.ts.
//
// Run: start Chrome with --remote-debugging-port=9333, then
//   CDP_URL=$(curl -s http://127.0.0.1:9333/json/version | jq -r .webSocketDebuggerUrl) \
//   deno test -A --config backend/test/ws.deno.json backend/test/test_ws_browser_fn.ts
import { FAKE } from "./ws_fakes/supabase.ts";

const eq = (a: unknown, b: unknown, what: string) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${what}: got ${JSON.stringify(a)}, wanted ${JSON.stringify(b)}`); };
const ok = (v: unknown, what: string) => { if (!v) throw new Error(what); };
const CDP = Deno.env.get("CDP_URL");
const BBPORT = 8772, SITE = 8773;
const J = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { "content-type": "application/json" } });
const sessions = new Map<string, { status: string; keepAlive: boolean; context?: string; persist?: boolean }>();
const made: unknown[] = [];
const ac = new AbortController();

Deno.test({ name: "the browser agent, end to end", ignore: !CDP, sanitizeOps: false, sanitizeResources: false, async fn() {
  Deno.serve({ port: SITE, hostname: "127.0.0.1", signal: ac.signal, onListen() {} }, (r) => {
    const p = new URL(r.url).pathname;
    const pages: Record<string, string> = {
      "/": `<!doctype html><title>Search Console</title><h1>Welcome</h1><a href="/login">Sign in</a><input placeholder="Inspect any URL"><button onclick="document.querySelector('h1').textContent='Inspecting '+document.querySelector('input').value">Inspect</button>`,
      "/login": `<!doctype html><title>Sign in</title><label for="p">Password</label><input type="password" id="p"><button onclick="location.href='/'">Next</button>`,
    };
    return new Response(pages[p] ?? "404", { headers: { "content-type": "text/html" } });
  });
  Deno.serve({ port: BBPORT, hostname: "127.0.0.1", signal: ac.signal, onListen() {} }, async (r) => {
    if (r.headers.get("x-bb-api-key") !== "bb_test") return J({ message: "Invalid API key" }, 401);
    const u = new URL(r.url), p = u.pathname, m = r.method;
    if (p === "/v1/projects/proj_1") return J({ id: "proj_1", name: "Aurora", concurrency: 3 });
    if (p === "/v1/contexts" && m === "POST") return J({ id: "ctx-1" });
    if (p === "/v1/sessions" && m === "POST") {
      const b = await r.json(); made.push(b);
      if (FAKE.tables.__free) return J({ message: "keepAlive is not available on the Free plan" }, 400);
      const id = `bb-${sessions.size + 1}`;
      sessions.set(id, { status: "RUNNING", keepAlive: b.keepAlive, context: b.browserSettings?.context?.id, persist: b.browserSettings?.context?.persist });
      return J({ id, status: "RUNNING", connectUrl: CDP, keepAlive: b.keepAlive });
    }
    const s = p.match(/^\/v1\/sessions\/([^/]+)(\/debug)?$/);
    if (s) {
      const ses = sessions.get(s[1]); if (!ses) return J({ message: "not found" }, 404);
      if (s[2]) { const list = await (await fetch("http://127.0.0.1:9333/json/list")).json() as { id: string; url: string; title: string; type: string }[];
        return J({ debuggerFullscreenUrl: `https://www.browserbase.com/devtools-fullscreen/inspector.html?wss=x/${s[1]}`, debuggerUrl: "d", wsUrl: "w",
          pages: list.filter((x) => x.type === "page").map((x) => ({ id: x.id, url: x.url, title: x.title, faviconUrl: "", debuggerUrl: "d", debuggerFullscreenUrl: `https://www.browserbase.com/devtools-fullscreen/inspector.html?page=${x.id}` })) }); }
      if (m === "POST") { const b = await r.json(); if (b.status === "REQUEST_RELEASE") ses.status = "COMPLETED"; return J({ id: s[1], status: ses.status }); }
      return J({ id: s[1], status: ses.status });
    }
    return J({ message: `no route ${m} ${p}` }, 404);
  });
  Deno.env.set("BROWSERBASE_API_KEY", "bb_test"); Deno.env.set("BROWSERBASE_PROJECT_ID", "proj_1");
  Deno.env.set("BROWSERBASE_BASE_URL", `http://127.0.0.1:${BBPORT}`);
  Deno.env.set("SUPABASE_URL", "http://fake"); Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "x");
  await import("../functions/aurora-ws-browser/index.ts"); // listens on :8000
  const call = async (body: unknown, token = "good.jwt.token") => { const r = await fetch("http://127.0.0.1:8000", { method: "POST", headers: { Authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify(body) }); return { status: r.status, j: await r.json() }; };
  const P = "proj-a", site = `http://127.0.0.1:${SITE}`;

  let r = await call({ action: "status" }, "nope");
  eq([r.j.keys, r.j.configured, JSON.stringify(r.j).includes("bb_test")], [{ BROWSERBASE_API_KEY: true, BROWSERBASE_PROJECT_ID: true }, true, false], "status signed out: yes/no only");
  r = await call({ action: "open", project: P });
  eq([r.status, r.j.session_id, r.j.fresh], [200, "bb-1", true], `open makes a session: ${JSON.stringify(r.j)}`);
  ok(r.j.live.includes("navbar=false"), "the live view hides Browserbase's bar");
  eq([sessions.get("bb-1")!.keepAlive, sessions.get("bb-1")!.context, sessions.get("bb-1")!.persist], [true, "ctx-1", true], "keepAlive and a persisted context");
  eq((made[0] as { browserSettings: { solveCaptchas: boolean } }).browserSettings.solveCaptchas, false, "checks are left to the person");
  r = await call({ action: "open", project: P });
  eq([r.j.session_id, r.j.fresh], ["bb-1", false], "the session is reused, not made again");

  r = await call({ action: "act", project: P, do: "navigate", url: `${site}/` });
  eq([r.status, r.j.title, r.j.handoff], [200, "Search Console", null], `navigate: ${JSON.stringify(r.j).slice(0, 300)}`);
  ok(r.j.live.includes("page="), "the live view follows the page Aurora drives");
  r = await call({ action: "act", project: P, do: "type", text: "Inspect any URL", value: "https://auroraprime.co.ke/" });
  eq(r.status, 200, `type: ${JSON.stringify(r.j)}`);
  r = await call({ action: "act", project: P, do: "click", text: "Inspect" });
  r = await call({ action: "act", project: P, do: "read" });
  ok(r.j.text.includes("Inspecting https://auroraprime.co.ke/"), `type, click and read: ${r.j.text}`);
  r = await call({ action: "act", project: P, do: "screenshot" });
  ok(r.j.screenshot?.length > 1000, "screenshot");

  r = await call({ action: "act", project: P, do: "click", text: "Sign in" });
  eq([r.j.title, r.j.handoff], ["Sign in", "signin"], "a sign-in page hands over to the person");
  r = await call({ action: "status", project: P });
  eq(r.j.handoff, "signin", "the hand-off is kept");
  r = await call({ action: "act", project: P, do: "type", text: "Password", value: "hunter2" });
  eq([r.status, r.j.handoff], [409, "signin"], "Aurora refuses to type into a password box");
  ok(/person's turn/.test(r.j.error), r.j.error);
  // the person signs in in the live view (here: the page moves on), then presses Done
  r = await call({ action: "act", project: P, do: "click", text: "Next" });
  r = await call({ action: "done", project: P });
  eq([r.j.handoff, r.j.title], [null, "Search Console"], "Done clears the hand-off and reads where the page is");

  r = await call({ action: "act", project: P, do: "click", text: "Something that isn't there" });
  ok(r.status === 404 && /Nothing on the page matches/.test(r.j.error), "a missing element is a real error");
  r = await call({ action: "status", project: P });
  ok(/Nothing on the page matches/.test(r.j.last_error), "and shows as the last error");

  r = await call({ action: "stop", project: P });
  eq([r.j.ok, sessions.get("bb-1")!.status], [true, "COMPLETED"], "stop releases the session (the context is saved)");
  r = await call({ action: "open", project: P });
  eq([r.j.session_id, sessions.get(r.j.session_id)!.context], ["bb-2", "ctx-1"], "the next session uses the same context, so sign-ins persist");
  // another project's session is released first: one context, one writer
  r = await call({ action: "open", project: "proj-b" });
  eq([sessions.get("bb-2")!.status, r.j.session_id], ["COMPLETED", "bb-3"], "only one open session per person");

  FAKE.tables.__free = [];
  await call({ action: "stop", project: "proj-b" });
  r = await call({ action: "open", project: "proj-b" });
  ok(r.status === 400 && /keepAlive is not available on the Free plan/.test(r.j.error), `Browserbase's own words come through: ${r.j.error}`);
  delete FAKE.tables.__free;

  Deno.env.set("BROWSERBASE_PROJECT_ID", "");
  r = await call({ action: "open", project: P });
  ok(r.status === 503 && /BROWSERBASE_PROJECT_ID/.test(r.j.error) && /Supabase/.test(r.j.error), "a missing key is named");
  Deno.env.set("BROWSERBASE_PROJECT_ID", "proj_1");

  r = await call({ action: "test" });
  for (const s of r.j.steps) console.log(`  ${s.ok ? "pass" : "FAIL"}  ${s.name}: ${s.detail}`);
  // this machine's Chrome can't reach the internet, so the example.com steps must fail with Chrome's own error
  const net = ["Open https://example.com", "Read the page", "Reconnect to the same session (it stayed open)"];
  ok(r.j.steps.filter((s: { name: string }) => !net.includes(s.name)).every((s: { ok: boolean }) => s.ok), "every step that doesn't need the internet passes");
  ok(/net::ERR_/.test(r.j.steps.find((s: { name: string }) => s.name === net[0])?.detail ?? "") || r.j.ok, "a page that can't load shows Chrome's error, never a pass");
  eq(r.j.steps[r.j.steps.length - 1].name, "Release the test session", "the test session is always released");
  ac.abort();
} });
