/**
 * The Workspace's browser agent: talks to the aurora-ws-browser Edge Function (Browserbase), which holds the keys and
 * the session's connect address. The Browser tab shows Browserbase's live view of the session in a frame (a live
 * stream of the real Chrome, which the person can click and type in), and sends each step (open, click, type, …) to
 * the server, which drives the page over the DevTools protocol.
 *
 * When a page asks to sign in or to prove you're human, the step answers handoff: the tab says "Your turn" and lets the
 * person use the live view until they press Done. Aurora's tools can wait for that with waitForHandoff().
 *
 * Server actions (see backend/functions/aurora-ws-browser): status, test, open, live, act, done, stop.
 */
import { useSyncExternalStore } from "react";
import { wsCall, type Keys, type TestStep } from "./sandbox";

export type BrowserStatus = { provider: string; keys: Keys; configured: boolean; signedIn: boolean; allowed?: boolean; reason?: string;
  session?: { id: string; status: string } | null; context?: string | null; last_url?: string | null; handoff?: string | null; last_error?: string | null };
export type Handoff = "signin" | "captcha" | null;
export type StepResult = { ok: true; session_id: string; url: string; title: string; handoff: Handoff; live: string; pages: { id: string; url: string; title: string; live: string }[];
  text?: string; links?: { t: string; h: string }[]; screenshot?: string; clicked?: string; typed_into?: string; note?: string };
export type BrowserState = {
  status: BrowserStatus | null; statusError: string | null;
  sessionId: string | null; live: string | null; url: string | null; title: string | null; handoff: Handoff;
  busy: string | null; lastError: string | null; lastAction: string | null; screenshot: string | null;
  test: TestStep[] | null; testing: boolean;
  /** why the cloud Chrome can't be used right now (Browserbase's plan has no browser minutes left); the tab reads pages instead */
  unavailable: string | null;
};
/** Browserbase answered 402 (its free browser minutes are used up): remembered for 6 hours, so the tab doesn't try each time. */
const OUT_KEY = "aurora_ws_browser_out";
const outOfMinutes = (): string | null => { try { const j = JSON.parse(localStorage.getItem(OUT_KEY) ?? "null") as { at: number; why: string } | null; return j && Date.now() - j.at < 6 * 3600_000 ? j.why : null; } catch { return null; } };
export const OUT_OF_MINUTES = "Aurora's cloud Chrome (Browserbase) has no browser minutes left on its plan, so the Browser tab shows pages with the simple reader instead. The owner can add minutes in Browserbase, or they come back with its next monthly allowance.";

export class BrowserAgent {
  state: BrowserState = { status: null, statusError: null, sessionId: null, live: null, url: null, title: null, handoff: null, busy: null, lastError: null, lastAction: null, screenshot: null, test: null, testing: false, unavailable: outOfMinutes() };
  private subs = new Set<() => void>();
  private waiting: (() => void)[] = [];
  private queue: Promise<unknown> = Promise.resolve();
  constructor(public project: string) {}
  subscribe = (f: () => void) => { this.subs.add(f); return () => { this.subs.delete(f); }; };
  get = () => this.state;
  private set(p: Partial<BrowserState>) { this.state = { ...this.state, ...p }; for (const f of this.subs) f(); }
  private call<T>(action: string, body: Record<string, unknown> = {}) { return wsCall<T>("aurora-ws-browser", action, { project: this.project, ...body }); }
  /** One step at a time: the page can only do one thing at once. */
  private serial<T>(label: string, f: () => Promise<T>): Promise<T> {
    const run = this.queue.then(async () => {
      this.set({ busy: label, lastAction: label, lastError: null });
      try { return await f(); }
      catch (e) {
        const msg = e instanceof Error ? e.message : String(e); const body = (e as { body?: { handoff?: Handoff } }).body;
        if ((e as { status?: number }).status === 402 || /minutes limit|upgrade your account/i.test(msg)) {
          try { localStorage.setItem(OUT_KEY, JSON.stringify({ at: Date.now(), why: msg })); } catch { /* storage off */ }
          this.set({ unavailable: OUT_OF_MINUTES, sessionId: null, live: null });
        }
        this.set({ lastError: msg, ...(body?.handoff ? { handoff: body.handoff } : {}) }); throw e;
      }
      finally { this.set({ busy: null }); }
    });
    this.queue = run.catch(() => {});
    return run;
  }
  private take(r: StepResult) {
    this.set({ sessionId: r.session_id, live: r.live || this.state.live, url: r.url, title: r.title, handoff: r.handoff, ...(r.screenshot ? { screenshot: r.screenshot } : {}) });
    if (!r.handoff) { const w = this.waiting; this.waiting = []; w.forEach((f) => f()); }
    return r;
  }

  async refresh() {
    try { const s = await this.call<BrowserStatus>("status"); this.set({ status: s, statusError: null, handoff: (s.handoff as Handoff) ?? this.state.handoff, url: this.state.url ?? s.last_url ?? null }); }
    catch (e) { this.set({ statusError: e instanceof Error ? e.message : String(e) }); }
  }
  /** Tries the cloud Chrome again (after minutes were added). */
  retry() { try { localStorage.removeItem(OUT_KEY); } catch { /* storage off */ } this.set({ unavailable: null, lastError: null }); }
  async runTest() {
    this.set({ testing: true, test: null });
    try { const r = await this.call<{ ok: boolean; steps: TestStep[] }>("test"); this.set({ test: r.steps }); }
    catch (e) { this.set({ test: [{ name: "Ask the server", ok: false, ms: 0, detail: e instanceof Error ? e.message : String(e) }] }); }
    finally { this.set({ testing: false }); void this.refresh(); }
  }
  /** Starts the session, or finds the one already open. */
  open() {
    return this.serial("Starting the browser…", async () => {
      const r = await this.call<{ session_id: string; live: string; url: string | null; handoff: Handoff }>("open");
      this.set({ sessionId: r.session_id, live: r.live, url: r.url ?? this.state.url, handoff: r.handoff });
      return r;
    });
  }
  /** One step. Steps: navigate {url}, back, forward, reload, click {selector|text}, type {selector|text, value, enter},
   * press {key}, scroll {dy}, read, screenshot, state. */
  act(step: string, args: Record<string, unknown> = {}) {
    const label = step === "navigate" ? `Opening ${args.url}` : step === "click" ? `Clicking ${args.text ?? args.selector}` : step === "type" ? `Typing into ${args.text ?? args.selector}` : `${step[0].toUpperCase()}${step.slice(1)}`;
    return this.serial(label, async () => this.take(await this.call<StepResult>("act", { do: step, ...args })));
  }
  navigate(url: string) { return this.act("navigate", { url }); }
  /** The person finished signing in (or the check): read where the page is now and let Aurora carry on. */
  done() { return this.serial("Checking the page…", async () => this.take(await this.call<StepResult>("done"))); }
  /** Resolves once the person has pressed Done (at once if nothing waits for them). */
  waitForHandoff(signal?: AbortSignal): Promise<void> {
    if (!this.state.handoff) return Promise.resolve();
    return new Promise((ok, no) => { this.waiting.push(ok); signal?.addEventListener("abort", () => no(new Error("Stopped"))); });
  }
  stop() {
    return this.serial("Closing the browser…", async () => { await this.call("stop"); this.set({ sessionId: null, live: null, handoff: null, screenshot: null }); const w = this.waiting; this.waiting = []; w.forEach((f) => f()); });
  }
  async refreshLive() { try { const r = await this.call<{ session_id: string; live: string }>("live"); this.set({ live: r.live, sessionId: r.session_id }); } catch (e) { this.set({ lastError: e instanceof Error ? e.message : String(e) }); } }
}

const agents = new Map<string, BrowserAgent>();
export const browserFor = (project: string) => { let a = agents.get(project); if (!a) { a = new BrowserAgent(project); agents.set(project, a); } return a; };
export function useBrowser(project: string): [BrowserState, BrowserAgent] {
  const a = browserFor(project);
  return [useSyncExternalStore(a.subscribe, a.get), a];
}
