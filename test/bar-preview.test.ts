// Aura Code builder's preview (auroraprime.co.ke/bar/) in a real headless Chrome. The repo is served on 127.0.0.1 with "/"
// answering "AURORA EMPIRE" like the home page and "/bar/" answering with a stand-in for the builder that makes its preview
// exactly as bar/bar.js does (codePreview, then guardPreview) in a frame with the builder's own sandbox. Every button and
// link of a real Aura Code site must stay on the site: "#contact" scrolls, "/" and "#" go to the top, and the builder's
// page or the home page never loads inside the preview. Photos (/api/media) and the builder's scripts still load.
//
// Run: start Chrome with --remote-debugging-port=9333, then
//   CDP_URL=$(curl -s http://127.0.0.1:9333/json/version | jq -r .webSocketDebuggerUrl) deno test -A test/bar-preview.test.ts
import { attach, evaluate, settle } from "../backend/functions/_shared/aurora-ws-cdp.ts";

const cdpUrl = Deno.env.get("CDP_URL");
const PORT = 8779, HOST = `http://127.0.0.1:${PORT}`;
const ROOT = new URL("..", import.meta.url).pathname;
const PNG = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII="), (c) => c.charCodeAt(0));

// the stand-in builder: same frame and sandbox as bar/index.html, preview made like bar/bar.js draw()
const BUILDER = (mode: string, guarded: boolean) => `<!doctype html><title>Aura Code</title><h1>AURA CODE BUILDER</h1>
<iframe id="preview" sandbox="allow-scripts allow-modals allow-popups" referrerpolicy="no-referrer" style="width:800px;height:500px"></iframe>
<script type="module">
import { codeLeaves, fallbackCode } from '/lib/code.js';
import { renderSite } from '/lib/bar.js';
import { guardPreview } from '/bar/preview-guard.js';
window.__msgs = []; addEventListener('message', e => { if (e.data) window.__msgs.push(e.data); });
const PROBE = '<script>addEventListener("message",function(e){var d=e.data||{};if(d.press){var el=document.querySelector(d.press);el&&el.click()}if(d.probe){var im=[].filter.call(document.images,function(i){return /api\\\\/media/.test(i.getAttribute("src"))});parent.postMessage({probe:{fab:!!document.getElementById("aurora-ai"),img:im.length&&im.every(function(i){return i.complete&&i.naturalWidth>0}),y:Math.round(scrollY)}},"*")}})<\\/script>';
function codePreview(src) {
  const doc = new DOMParser().parseFromString(src, 'text/html');
  codeLeaves(doc).forEach((e, i) => e.setAttribute('data-ae', String(i)));
  [...doc.images].forEach((im, i) => im.setAttribute('data-aei', String(i)));
  const s1 = doc.createElement('script'); s1.src = '/bar/edit.js'; s1.defer = true; doc.body.append(s1);
  const l = doc.createElement('link'); l.rel = 'stylesheet'; l.href = '/bar/guide.css'; doc.head.append(l);
  const s2 = doc.createElement('script'); s2.src = '/bar/guide.js'; s2.defer = true; doc.body.append(s2);
  return '<!doctype html>\\n' + doc.documentElement.outerHTML;
}
let site;
if (${JSON.stringify(mode)} === 'template') {
  site = renderSite({ title: 'Your Brand', tagline: 'x', template: 'aurora', accent: 'gold', hero: { eyebrow: 'HI', headline: 'Big idea', sub: 'Sub', cta: { label: 'Get started', href: '#contact' } },
    sections: [{ kind: 'cards', title: 'What we do', intro: '', items: [{ title: 'A', text: 'a' }, { title: 'B', text: 'b' }, { title: 'C', text: 'c' }] }], contact: { title: 'Get in touch', text: 'Hello' } }, '', { edit: true });
  site = site.replace('</body>', PROBE + '</body>');
} else {
  site = fallbackCode('A bakery in Nairobi selling fresh bread', [], { whatsapp: '254700000000' })
    .replace('</body>', '<a id="t-hash" href="#">Top</a><a id="t-root" href="/">Home</a><a id="t-roothash" href="/#faq">FAQ</a><button id="t-loc" onclick="location.href=\\'/order\\'">Order</button><img src="/api/media?id=0123456789abcdef0123" alt="bread">' + PROBE + '</body>');
  site = codePreview(site);
}
document.getElementById('preview').srcdoc = ${guarded} ? guardPreview(site) : site;
</script>`;

Deno.test({ name: "Aura Code builder preview: every button stays on the site and the photos and builder scripts still load", ignore: !cdpUrl, sanitizeOps: false, sanitizeResources: false, async fn() {
  const ac = new AbortController();
  let mode = "code", guarded = true;
  Deno.serve({ port: PORT, hostname: "127.0.0.1", signal: ac.signal, onListen() {} }, async (r) => {
    const u = new URL(r.url);
    if (u.pathname === "/") return new Response("<title>AURORA EMPIRE</title><h1>AURORA EMPIRE home page</h1>", { headers: { "content-type": "text/html" } });
    if (u.pathname === "/bar/" || u.pathname === "/bar") return new Response(BUILDER(mode, guarded), { headers: { "content-type": "text/html" } });
    if (u.pathname === "/api/media") return new Response(PNG, { headers: { "content-type": "image/png" } });
    try {
      const f = await Deno.readFile(ROOT + u.pathname.replace(/^\/+/, ""));
      return new Response(f, { headers: { "content-type": u.pathname.endsWith(".js") ? "text/javascript" : u.pathname.endsWith(".css") ? "text/css" : "text/html" } });
    } catch { return new Response("<title>AURORA EMPIRE</title>not found", { status: 404, headers: { "content-type": "text/html" } }); }
  });
  const p = await attach(cdpUrl!);
  const frameUrl = async () => (await p.cdp.send<{ frameTree: { childFrames?: { frame: { url: string } }[] } }>("Page.getFrameTree", {}, p.sid)).frameTree.childFrames?.[0]?.frame.url ?? "";
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const load = async () => { await p.cdp.send("Page.navigate", { url: `${HOST}/bar/` }, p.sid); await settle(p); await wait(1500); };
  const post = (m: unknown) => evaluate(p, `document.getElementById('preview').contentWindow.postMessage(${JSON.stringify(m)},'*')`);
  const probe = async () => { await evaluate(p, "window.__msgs=[]"); await post({ probe: 1 }); await wait(300); return (await evaluate<{ probe?: { fab: boolean; img: boolean; y: number } }[]>(p, "window.__msgs")).find((m) => m.probe)?.probe; };
  const press = async (sel: string) => { await evaluate(p, "window.__msgs=[]"); await post({ press: sel }); await wait(1200); return { url: await frameUrl(), msgs: await evaluate<Record<string, unknown>[]>(p, "window.__msgs") }; };
  const fails: string[] = [];
  const expect = (what: string, ok: boolean, got?: unknown) => { if (ok) console.log(`  ok  ${what}`); else fails.push(`${what}: ${JSON.stringify(got)}`); };
  try {
    // the cause, as it was: "#contact" loads the builder's own page inside the preview
    guarded = false; mode = "code"; await load();
    let r = await press('a[href="#contact"]');
    expect("before the fix, Get in touch (#contact) loads the builder page inside the preview", r.url.startsWith(`${HOST}/bar/`), r.url);
    await load(); r = await press("#t-root");
    expect("before the fix, a '/' link loads the AURORA EMPIRE home page inside the preview", r.url === `${HOST}/`, r.url);

    guarded = true;
    await load();
    const first = await probe();
    expect("the photos (/api/media) and the builder's own scripts (guide.js) still load", !!first && first.fab && first.img, first);
    for (const sel of ['a[href="#contact"]', 'a[href="#offer"]', 'a[href="#about"]', 'a[href="#top"]', "#t-roothash"]) {
      await load(); r = await press(sel); const pr = await probe();
      expect(`${sel} stays on the site and scrolls to its section`, r.url === "about:srcdoc" && !!pr && pr.y > 0 || (sel === 'a[href="#top"]' && r.url === "about:srcdoc"), { url: r.url, pr });
    }
    for (const sel of ["#t-hash", "#t-root"]) {
      await load(); await post({ press: 'a[href="#faq"]' }); await wait(1200); r = await press(sel); const pr = await probe();
      expect(`${sel} stays on the site and goes back to the top`, r.url === "about:srcdoc" && !!pr && pr.y < 50, { url: r.url, pr });
    }
    await load(); r = await press("#t-loc");
    expect("code that sets location to a page the site doesn't have stays put and tells the builder", r.url === "about:srcdoc" && r.msgs.some((m) => m.t === "ae-nav" && m.href === "/order"), r);

    mode = "template"; await load();
    r = await press('a[href="#contact"]');
    expect("template site: Get started (#contact) stays on the site", r.url === "about:srcdoc", r.url);
  } finally { p.cdp.close(); ac.abort(); }
  if (fails.length) throw new Error(`\n${fails.join("\n")}`);
} });
