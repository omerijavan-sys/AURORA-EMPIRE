// The browser agent's page driving (backend/functions/_shared/aurora-ws-cdp.ts) against a real headless Chrome.
// Browserbase hands out the same kind of CDP WebSocket address, so this checks everything but Browserbase's own API.
//
// Run: start Chrome with --remote-debugging-port=9333, then
//   CDP_URL=$(curl -s http://127.0.0.1:9333/json/version | jq -r .webSocketDebuggerUrl) \
//   deno test -A backend/test/test_ws_cdp.ts
import { attach, clickAt, evaluate, find, press, settle, stateOf } from "../functions/_shared/aurora-ws-cdp.ts";
import { Demux, stripMarkers } from "../functions/_shared/aurora-ws-sandbox.ts";

const eq = (a: unknown, b: unknown, what: string) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${what}: got ${JSON.stringify(a)}, wanted ${JSON.stringify(b)}`); };
const ok = (v: unknown, what: string) => { if (!v) throw new Error(what); };

Deno.test("session output: markers split stdout from stderr, even across chunks", () => {
  const out: string[] = [];
  const d = new Demux();
  const bytes = new Uint8Array([1, 1, 1, ...new TextEncoder().encode("hello\n"), 2, 2]);
  d.push(bytes, (k, t) => out.push(`${k}:${t}`));
  d.push(new Uint8Array([2, ...new TextEncoder().encode("oops\n"), 1, 1, 1, ...new TextEncoder().encode("é")]), (k, t) => out.push(`${k}:${t}`));
  eq(out, ["out:hello\n", "err:oops\n", "out:é"], "demux");
  eq(stripMarkers("\u0001\u0001\u0001a\u0002\u0002\u0002b"), "ab", "strip");
});

const PAGES: Record<string, string> = {
  "/": `<!doctype html><title>Home</title><h1>Shop</h1><input placeholder="Search products" id="q"><button onclick="document.querySelector('h1').textContent='Found: '+document.getElementById('q').value">Search</button><a href="/login">Sign in</a><div style="height:3000px"></div><p id="end">End</p>`,
  "/login": `<!doctype html><title>Sign in</title><label for="e">Email</label><input type="email" id="e"><label for="p">Password</label><input type="password" id="p"><button>Next</button>`,
  "/accounts/signin": `<!doctype html><title>Sign in – Google Accounts</title><input type="email" name="identifier" placeholder="Email or phone"><button>Next</button>`,
  "/check": `<!doctype html><title>Just a moment...</title><div class="cf-turnstile"></div>`,
};
const cdpUrl = Deno.env.get("CDP_URL");
Deno.test({ name: "drives a real Chrome page: open, type, click, press, scroll, read, screenshot, hand-off detection", ignore: !cdpUrl, sanitizeOps: false, sanitizeResources: false, async fn() {
  const ac = new AbortController();
  const server = Deno.serve({ port: 8766, hostname: "127.0.0.1", signal: ac.signal, onListen() {} }, (r) => new Response(PAGES[new URL(r.url).pathname] ?? "nope", { headers: { "content-type": "text/html" } }));
  const p = await attach(cdpUrl!);
  try {
    const go = async (path: string) => { const r = await p.cdp.send<{ errorText?: string }>("Page.navigate", { url: `http://127.0.0.1:8766${path}` }, p.sid, 20000); if (r.errorText) throw new Error(r.errorText); await settle(p); };
    await go("/");
    eq((await stateOf(p)).handoff, null, "a normal page needs no hand-off");
    const box = await find(p, "", "Search products");
    eq(box.tag, "input", "found the box by its placeholder");
    await clickAt(p, box.x, box.y);
    await p.cdp.send("Input.insertText", { text: "red shoes" }, p.sid);
    const btn = await find(p, "", "Search");
    eq(btn.tag, "button", "found the button by its words (an exact match beats the placeholder)");
    await clickAt(p, btn.x, btn.y);
    eq(await evaluate<string>(p, "document.querySelector('h1').textContent"), "Found: red shoes", "typing and clicking worked");
    await evaluate(p, "window.scrollBy(0, 2000)");
    ok(await evaluate<number>(p, "window.scrollY") > 1000, "scrolled");
    const bad = await find(p, "", "Nothing like this").catch((e) => e.message);
    ok(/Nothing on the page matches/.test(bad), `a missing element says so: ${bad}`);
    const link = await find(p, "a[href='/login']", "");
    await clickAt(p, link.x, link.y); await settle(p);
    const login = await stateOf(p);
    eq([login.title, login.handoff], ["Sign in", "signin"], "a password box means it's the person's turn");
    const pw = await find(p, "", "Password");
    eq(pw.password, true, "the password box is recognised by its label");
    await go("/accounts/signin");
    eq((await stateOf(p)).handoff, "signin", "an email-first sign-in page is a hand-off too");
    await go("/check");
    eq((await stateOf(p)).handoff, "captcha", "a human check is a hand-off");
    await go("/");
    const q = await find(p, "#q", "");
    await clickAt(p, q.x, q.y); await press(p, "Enter");
    const shot = await p.cdp.send<{ data: string }>("Page.captureScreenshot", { format: "jpeg", quality: 40 }, p.sid);
    ok(shot.data.length > 1000, "screenshot");
  } finally { p.cdp.close(); ac.abort(); await server.finished; }
} });
