/**
 * Aurora Workspace's browser agent: driving one page of a hosted Chrome over the Chrome DevTools Protocol (CDP), on a
 * plain WebSocket (no Playwright or Puppeteer: they need Node APIs the Edge runtime doesn't have). Used by
 * aurora-ws-browser with a Browserbase session's connect address; the tests use a local headless Chrome.
 */
export class Fail extends Error { constructor(public status: number, msg: string, public extra: Record<string, unknown> = {}) { super(msg); } }
export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------- Chrome DevTools Protocol, over one WebSocket
export class Cdp {
  private n = 0; private wait = new Map<number, { ok: (v: unknown) => void; no: (e: Error) => void }>();
  private constructor(private ws: WebSocket) {
    ws.onmessage = (m) => {
      let msg: { id?: number; result?: unknown; error?: { message?: string } };
      try { msg = JSON.parse(typeof m.data === "string" ? m.data : new TextDecoder().decode(m.data as ArrayBuffer)); } catch { return; }
      if (msg.id === undefined) return;
      const w = this.wait.get(msg.id); if (!w) return;
      this.wait.delete(msg.id);
      if (msg.error) w.no(new Error(msg.error.message ?? "CDP error")); else w.ok(msg.result);
    };
    ws.onclose = () => { for (const w of this.wait.values()) w.no(new Error("The browser connection closed.")); this.wait.clear(); };
  }
  static open(url: string, ms = 15000): Promise<Cdp> {
    return new Promise((ok, no) => {
      let ws: WebSocket;
      try { ws = new WebSocket(url); } catch (e) { no(new Fail(502, `Couldn't open the browser connection: ${e instanceof Error ? e.message : String(e)}`)); return; }
      const t = setTimeout(() => { try { ws.close(); } catch { /* closed */ } no(new Fail(504, `The browser connection didn't open within ${ms / 1000} s.`)); }, ms);
      ws.onopen = () => { clearTimeout(t); ok(new Cdp(ws)); };
      ws.onerror = () => { clearTimeout(t); no(new Fail(502, "The browser connection was refused (the session may have ended).")); };
    });
  }
  send<T = Record<string, unknown>>(method: string, params: Record<string, unknown> = {}, sessionId?: string, ms = 20000): Promise<T> {
    const id = ++this.n;
    return new Promise<T>((ok, no) => {
      const t = setTimeout(() => { this.wait.delete(id); no(new Error(`${method} took longer than ${ms / 1000} s.`)); }, ms);
      this.wait.set(id, { ok: (v) => { clearTimeout(t); ok(v as T); }, no: (e) => { clearTimeout(t); no(new Error(`${method}: ${e.message}`)); } });
      this.ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
    });
  }
  close() { try { this.ws.close(); } catch { /* closed */ } }
}

export type Page = { cdp: Cdp; sid: string; targetId: string };
export async function attach(connectUrl: string, prefer?: string | null): Promise<Page> {
  const cdp = await Cdp.open(connectUrl);
  try {
    const { targetInfos } = await cdp.send<{ targetInfos: { targetId: string; type: string; url: string }[] }>("Target.getTargets");
    const pages = targetInfos.filter((t) => t.type === "page" && !t.url.startsWith("devtools://"));
    let target = pages.find((p) => prefer && p.url === prefer) ?? pages[pages.length - 1];
    if (!target) { const { targetId } = await cdp.send<{ targetId: string }>("Target.createTarget", { url: "about:blank" }); target = { targetId, type: "page", url: "about:blank" }; }
    const { sessionId } = await cdp.send<{ sessionId: string }>("Target.attachToTarget", { targetId: target.targetId, flatten: true });
    await cdp.send("Target.activateTarget", { targetId: target.targetId }).catch(() => {});
    return { cdp, sid: sessionId, targetId: target.targetId };
  } catch (e) { cdp.close(); throw e; }
}
export const evaluate = async <T>(p: Page, expression: string, ms = 15000): Promise<T> => {
  const r = await p.cdp.send<{ result?: { value?: T }; exceptionDetails?: { text?: string; exception?: { description?: string } } }>("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }, p.sid, ms);
  if (r.exceptionDetails) throw new Error(`On the page: ${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text ?? "script error"}`.slice(0, 400));
  return r.result?.value as T;
};
export async function settle(p: Page, ms = 15000) {
  const until = Date.now() + ms;
  await sleep(300);
  while (Date.now() < until) {
    const s = await evaluate<string>(p, "document.readyState", 5000).catch(() => "loading");
    if (s === "complete") return;
    await sleep(400);
  }
}
export type PageState = { url: string; title: string; handoff: "signin" | "captcha" | null };
export const DETECT = `(() => {
  const vis = (e) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none"; };
  const text = ((document.title || "") + " " + (document.body ? document.body.innerText : "").slice(0, 3000));
  const captcha = !!document.querySelector('iframe[src*="recaptcha"],iframe[src*="hcaptcha"],iframe[src*="challenges.cloudflare.com"],iframe[src*="arkoselabs"],.g-recaptcha,.h-captcha,.cf-turnstile,#challenge-form,#cf-challenge-running')
    || /just a moment\\.\\.\\.|verify you are human|are you a robot|unusual traffic|press (and|&) hold|confirm you('|’)re not a robot/i.test(text);
  const pw = [...document.querySelectorAll('input[type="password"]')].some(vis);
  const loginUrl = /(^|\\.)accounts\\.google\\.com$|(^|\\.)login\\.|(^|\\.)signin\\./i.test(location.hostname) || /\\/(log-?in|sign-?in|signin|auth|oauth|sso)(\\/|$|\\?)/i.test(location.pathname);
  const idBox = [...document.querySelectorAll('input[type="email"],input[autocomplete="username"],input[name="identifier"]')].some(vis);
  return { url: location.href, title: document.title, handoff: captcha ? "captcha" : (pw || (loginUrl && idBox)) ? "signin" : null };
})()`;
export const stateOf = (p: Page) => evaluate<PageState>(p, DETECT);

// finds an element by CSS selector or by what it says (buttons, links, labels, placeholders), scrolls to it, and
// answers its centre and whether it is a password box
export const FIND = (selector: string, text: string) => `(() => {
  const vis = (e) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none"; };
  let el = null;
  const sel = ${JSON.stringify(selector)}, want = ${JSON.stringify(text)}.trim().toLowerCase();
  if (sel) { try { el = [...document.querySelectorAll(sel)].find(vis) || null; } catch (e) { return { error: "That isn't a valid CSS selector: " + e.message }; } }
  if (!el && want) {
    const say = (e) => [e.innerText, e.value, e.getAttribute("aria-label"), e.getAttribute("placeholder"), e.getAttribute("title"), e.getAttribute("name"), e.id && document.querySelector('label[for="' + CSS.escape(e.id) + '"]')?.innerText].filter(Boolean).join(" ").trim().toLowerCase();
    const all = [...document.querySelectorAll('a,button,input,textarea,select,[role="button"],[role="link"],[role="tab"],[role="menuitem"],[role="option"],[role="textbox"],[role="combobox"],[contenteditable="true"],label,summary')].filter(vis);
    el = all.find((e) => say(e) === want) || all.find((e) => say(e).startsWith(want)) || all.find((e) => say(e).includes(want)) || null;
    if (el && el.tagName === "LABEL" && el.control) el = el.control;
  }
  if (!el) return { error: "Nothing on the page matches " + (sel ? "the selector " + sel : "“" + ${JSON.stringify(text)} + "”") + "." };
  el.scrollIntoView({ block: "center", inline: "center" });
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2, password: el.tagName === "INPUT" && el.type === "password", tag: el.tagName.toLowerCase(), label: (el.innerText || el.value || el.getAttribute("aria-label") || el.getAttribute("placeholder") || "").trim().slice(0, 80) };
})()`;
export type Found = { x: number; y: number; password: boolean; tag: string; label: string; error?: string };
export async function find(p: Page, selector: string, text: string): Promise<Found> {
  if (!selector && !text) throw new Fail(400, "Say what to click: a CSS selector, or the words on it.");
  const f = await evaluate<Found>(p, FIND(selector, text));
  if (f.error) throw new Fail(404, f.error);
  return f;
}
export async function clickAt(p: Page, x: number, y: number) {
  await p.cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y }, p.sid);
  await p.cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", x, y, button: "left", clickCount: 1 }, p.sid);
  await p.cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", x, y, button: "left", clickCount: 1 }, p.sid);
}
export const KEYS: Record<string, { code: string; vk: number; text?: string }> = {
  Enter: { code: "Enter", vk: 13, text: "\r" }, Tab: { code: "Tab", vk: 9 }, Escape: { code: "Escape", vk: 27 }, Backspace: { code: "Backspace", vk: 8 },
  ArrowDown: { code: "ArrowDown", vk: 40 }, ArrowUp: { code: "ArrowUp", vk: 38 }, ArrowLeft: { code: "ArrowLeft", vk: 37 }, ArrowRight: { code: "ArrowRight", vk: 39 },
  PageDown: { code: "PageDown", vk: 34 }, PageUp: { code: "PageUp", vk: 33 }, Space: { code: "Space", vk: 32, text: " " },
};
export async function press(p: Page, key: string) {
  const k = KEYS[key]; if (!k) throw new Fail(400, `Aurora can press ${Object.keys(KEYS).join(", ")}.`);
  const base = { key: key === "Space" ? " " : key, code: k.code, windowsVirtualKeyCode: k.vk, nativeVirtualKeyCode: k.vk };
  await p.cdp.send("Input.dispatchKeyEvent", { type: k.text ? "keyDown" : "rawKeyDown", ...base, ...(k.text ? { text: k.text } : {}) }, p.sid);
  await p.cdp.send("Input.dispatchKeyEvent", { type: "keyUp", ...base }, p.sid);
}
export const goodUrl = (u: string) => { try { const x = new URL(u); return (x.protocol === "https:" || x.protocol === "http:") && !!x.hostname; } catch { return false; } };

