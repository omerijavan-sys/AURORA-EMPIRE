// Static Preview in a real headless Chrome: the page Aurora built runs in the same sandboxed srcdoc frame as the
// Workspace's Preview tab, inside a host page that stands in for auroraprime.co.ke/ai (every address answers with
// "AURORA AI", like the app's own fallback). Buttons, links, forms and code that change page must stay in the frame and
// ask the app for the project's page, never open the host (Aurora AI) inside the preview.
//
// Run: start Chrome with --remote-debugging-port=9333, then
//   CDP_URL=$(curl -s http://127.0.0.1:9333/json/version | jq -r .webSocketDebuggerUrl) \
//   deno test -A apps/aurora-ai/test/workspace-preview/preview.test.ts
import { attach, evaluate, settle } from "../../../../backend/functions/_shared/aurora-ws-cdp.ts";
import { buildPreview, guardPreview } from "../../src/workspace/files.ts";

const cdpUrl = Deno.env.get("CDP_URL");
const PORT = 8777;
const HOST = `http://127.0.0.1:${PORT}`;

// what the project holds: a landing page with every kind of "Get started"
const PAGE = `<!doctype html><html><head><title>Landing</title></head><body>
<a id="top" href="#">Get started</a>
<a id="hash" href="#pricing">Pricing</a>
<a id="page" href="about.html">About</a>
<a id="root" href="/">Home</a>
<button id="onclick" onclick="window.location.href='signup.html'">Sign up</button>
<button id="assign">Dashboard</button>
<button id="mod">Pricing page</button>
<button id="hidden" onclick="var l=window['location'];l.href='sneaky.html'">Sneaky</button>
<form id="f1" action="/signup"><button id="f1b">Join</button></form>
<form id="f2"><button id="f2b">Send</button></form>
<div style="height:3000px"></div><h2 id="pricing">Pricing</h2>
<script>document.getElementById('assign').addEventListener('click',function(){location.assign('/dashboard')});</script>
<script type="module">document.getElementById('mod').onclick=()=>{ window.location = 'pricing.html'; };</script>
<script>window.addEventListener('message',function(e){if(e.data&&e.data.press){var el=document.getElementById(e.data.press);el.click();}});</script>
</body></html>`;
const files = new Map([["index.html", PAGE], ["about.html", "<p>About</p>"]]);

let SANDBOX = "allow-scripts allow-forms allow-modals";
const host = (srcdoc: string) => `<!doctype html><title>AURORA AI</title><h1>AURORA AI</h1>
<script>window.__msgs=[];window.addEventListener('message',function(e){if(e.data&&e.data.auroraPreview)window.__msgs.push(e.data)});</script>
<iframe id="pv" sandbox="${SANDBOX}" style="width:600px;height:400px"></iframe>
<script>document.getElementById('pv').srcdoc=${JSON.stringify(srcdoc).replace(/<\//g, "<\\/")};</script>`;

Deno.test({ name: "static Preview: buttons, links and forms stay in the preview and never open Aurora AI in it", ignore: !cdpUrl, sanitizeOps: false, sanitizeResources: false, async fn() {
  let srcdoc = "";
  const ac = new AbortController();
  Deno.serve({ port: PORT, hostname: "127.0.0.1", signal: ac.signal, onListen() {} }, (r) => {
    const u = new URL(r.url);
    if (u.pathname === "/ai/" && u.searchParams.has("workspace")) return new Response(host(srcdoc), { headers: { "content-type": "text/html" } });
    return new Response(u.pathname === "/" ? "<title>AURORA EMPIRE</title><h1>AURORA EMPIRE site</h1>" : "<title>AURORA AI</title><h1>AURORA AI (opened inside the preview)</h1>", { headers: { "content-type": "text/html" } });
  });
  const p = await attach(cdpUrl!);
  const frameUrl = async () => {
    const t = await p.cdp.send<{ frameTree: { childFrames?: { frame: { url: string } }[] } }>("Page.getFrameTree", {}, p.sid);
    return t.frameTree.childFrames?.[0]?.frame.url ?? "";
  };
  const load = async (doc: string) => {
    srcdoc = doc;
    await p.cdp.send("Page.navigate", { url: `${HOST}/ai/?workspace` }, p.sid);
    await settle(p); await new Promise((r) => setTimeout(r, 400));
  };
  const press = async (id: string) => {
    await evaluate(p, "window.__msgs=[]");
    await evaluate(p, `document.getElementById('pv').contentWindow.postMessage({press:${JSON.stringify(id)}},'*')`);
    await new Promise((r) => setTimeout(r, 700));
    return { url: await frameUrl(), msgs: await evaluate<{ auroraPreview: string; href?: string; message?: string; level?: string }[]>(p, "window.__msgs") };
  };
  const fails: string[] = [];
  const expect = (what: string, cond: boolean, got: unknown) => { if (!cond) fails.push(`${what}: ${JSON.stringify(got)}`); else console.log(`  ok  ${what}`); };
  try {
    // the cause: in a srcdoc frame, a "#" link resolves against the app's own address, so it opens the app in the frame
    await load(`<a id="x" href="#">Get started</a><script>window.addEventListener('message',function(e){document.getElementById(e.data.press).click()})</script>`);
    let r = await press("x");
    expect("without the fix, a '#' link opens the host (Aurora AI) inside the frame", r.url.startsWith(HOST), r.url);

    const built = buildPreview("index.html", files);
    const cases: [string, (r: { url: string; msgs: { auroraPreview: string; href?: string; message?: string; level?: string }[] }) => boolean][] = [
      ["top", (r) => !r.msgs.some((m) => m.auroraPreview === "go")],
      ["hash", (r) => !r.msgs.some((m) => m.auroraPreview === "go")],
      ["page", (r) => r.msgs.some((m) => m.auroraPreview === "go" && m.href === "about.html")],
      ["root", (r) => r.msgs.some((m) => m.auroraPreview === "go" && m.href === "/")],
      ["onclick", (r) => r.msgs.some((m) => m.auroraPreview === "go" && m.href === "signup.html")],
      ["assign", (r) => r.msgs.some((m) => m.auroraPreview === "go" && m.href === "/dashboard")],
      ["mod", (r) => r.msgs.some((m) => m.auroraPreview === "go" && m.href === "pricing.html")],
      ["hidden", () => true], // code the rewrite can't see: the about:blank base makes the address invalid, so nothing opens
      ["f1b", (r) => r.msgs.some((m) => m.auroraPreview === "go" && m.href === "/signup")],
      ["f2b", (r) => r.msgs.some((m) => m.auroraPreview === "console" && /Form submitted/.test(m.message ?? ""))],
    ];
    for (const [id, check] of cases) {
      await load(built);
      r = await press(id);
      expect(`"${id}" keeps the preview on the project's page`, r.url === "about:srcdoc", r.url);
      expect(`"${id}" tells the app what it should open`, check(r), r.msgs);
    }

    // the Preview of code in chat and Aura Code: a bare page Aurora wrote, in that frame's own sandbox (popups allowed)
    SANDBOX = "allow-scripts allow-modals allow-forms allow-popups";
    const PRESS = `<script>window.addEventListener('message',function(e){if(e.data&&e.data.press)document.getElementById(e.data.press).click()});var said=0;window.addEventListener('scroll',function(){if(!said++)console.log('scrolled')})</script>`;
    const SITE = `<nav><a id="logo" href="/">Brand</a> <a id="feat" href="/#features">Features</a></nav>
<a id="cta" class="btn" href="/" target="_top">Get started</a>
<button id="start" onclick="location.href='/signup'">Start free</button>
<button id="win" onclick="window.open('/login')">Log in</button>
<form id="nl" action="/subscribe" method="post"><input name="e"><button id="nlb">Subscribe</button></form>
<div style="height:2000px"></div><section id="features">Features</section>${PRESS}`;
    await load(SITE);
    r = await press("logo");
    expect("without the guard, a '/' link in a chat preview opens the AURORA EMPIRE site inside it", r.url === `${HOST}/`, r.url);
    for (const id of ["logo", "feat", "cta", "start", "win", "nlb"]) {
      await load(guardPreview(SITE));
      r = await press(id);
      expect(`chat preview: "${id}" stays on the page Aurora wrote`, r.url === "about:srcdoc", r.url);
      if (id === "feat") expect(`chat preview: "/#features" scrolls to the section on this page`, r.msgs.some((m) => m.message === "scrolled") && !r.msgs.some((m) => m.auroraPreview === "go"), r.msgs);
    }
    // a page with a doctype and no <head> (how the chat preview wraps CSS and SVG) keeps standards mode
    await load(guardPreview(`<!doctype html><meta name="viewport" content="width=device-width"><a id="x" href="#">Home</a>${PRESS}`));
    r = await press("x");
    expect("chat preview: '#' stays on the page", r.url === "about:srcdoc", r.url);
  } finally {
    p.cdp.close(); ac.abort();
  }
  if (fails.length) throw new Error(`\n${fails.join("\n")}`);
} });
