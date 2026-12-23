import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { AlertTriangle, ArrowLeft, Calendar, Check, Github, HardDrive, Loader2, Mail, MessageSquare, NotebookText, Plug, RefreshCw, Sparkles, Hash, Search, X } from "lucide-react";
import { catalog, connectApp, ConnectorError, disconnectApp, refreshConnectors, useConnectors, type AppState, type CatalogApp, type How } from "./connectors";
import type { PlanId } from "./plans";

const ICONS: Record<string, typeof Mail> = { gmail: Mail, googlecalendar: Calendar, github: Github, googledrive: HardDrive, slack: Hash, notion: NotebookText, discord: MessageSquare };
const COLORS: Record<string, string> = { gmail: "text-rose-300", googlecalendar: "text-sky-300", github: "text-white", googledrive: "text-amber-300", slack: "text-fuchsia-300", notion: "text-white/80", discord: "text-indigo-300" };
const linkBtn = "inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 text-xs font-semibold disabled:opacity-40";
const goBtn = `${linkBtn} bg-gradient-to-r from-cyan-400 to-fuchsia-500 text-black`;

/** What one card needs, from the person's own apps or from the catalog. */
type Card = { slug: string; name: string; description: string; note: string | null; logo: string | null; how: How; status: AppState; usable: boolean; categories?: string[] };

const Logo = ({ slug, logo }: { slug: string; logo: string | null }) => {
  const [broken, setBroken] = useState(false);
  const Icon = ICONS[slug] ?? Plug;
  return (
    <span className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-white/10">
      {logo && !broken ? <img src={logo} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setBroken(true)} className="h-6 w-6 object-contain" />
        : <Icon className={`h-5 w-5 ${COLORS[slug] ?? "text-white/70"}`} />}
    </span>
  );
};

/** Connectors: link your own apps so Aurora can read them in chat (and act in them after you confirm). Every Composio app can be found with the search box. */
const Connectors = ({ onClose, onNeedPlan, onSignIn }: { onClose: () => void; onNeedPlan: (why: string, needs?: PlanId) => void; onSignIn: () => void }) => {
  const view = useConnectors();
  const [loading, setLoading] = useState(!view);
  const [busy, setBusy] = useState<string | null>(null);   // the app being connected or disconnected: its buttons wait

  // the whole catalog, searchable, one page at a time
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<{ q: string; items: CatalogApp[]; next: string | null; total: number | null } | null>(null);
  const [searching, setSearching] = useState(false);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const asked = useRef(0);

  const load = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    try { await refreshConnectors(); }
    catch (e) { if (e instanceof ConnectorError && e.signin) onSignIn(); else if (!quiet) toast.error(e instanceof Error ? e.message : "Couldn't load your apps"); }
    finally { setLoading(false); }
  }, [onSignIn]);
  useEffect(() => { void load(!!view); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // coming back from signing in to an app (another tab, or the Android app's browser): check again
  useEffect(() => {
    const again = () => { if (document.visibilityState === "visible") void load(true); };
    document.addEventListener("visibilitychange", again);
    return () => document.removeEventListener("visibilitychange", again);
  }, [load]);

  const fetchPage = useCallback(async (q: string, cursor?: string | null) => {
    const n = ++asked.current;
    setSearching(true); setCatalogError(null);
    try {
      const r = await catalog(q, cursor);
      if (n !== asked.current) return;   // a newer search replaced this one
      setFound((prev) => ({ q, items: cursor && prev?.q === q ? [...prev.items, ...r.items.filter((x) => !prev.items.some((y) => y.slug === x.slug))] : r.items, next: r.next, total: r.total }));
    } catch (e) {
      if (n !== asked.current) return;
      if (e instanceof ConnectorError && e.signin) onSignIn();
      else setCatalogError(e instanceof Error ? e.message : "Couldn't load the apps");
    } finally { if (n === asked.current) setSearching(false); }
  }, [onSignIn]);
  // search as they type (a moment after they stop), and the first page once connectors are on
  useEffect(() => {
    if (!view?.configured) return;
    const q = query.trim();
    const t = setTimeout(() => void fetchPage(q), q ? 350 : 0);
    return () => clearTimeout(t);
  }, [query, view?.configured, fetchPage]);

  const mine = useMemo(() => new Map((view?.apps ?? []).map((a) => [a.slug, a])), [view]);
  /** A catalog app with the person's latest state (their list is fresher than a page loaded earlier). */
  const withState = (c: CatalogApp): Card => {
    const m = mine.get(c.slug);
    return { ...c, note: m?.note ?? null, status: m ? m.status : "not_connected", usable: !!m?.usable, logo: c.logo ?? m?.logo ?? null };
  };

  const connect = async (a: Card) => {
    if (busy) return;
    setBusy(a.slug);
    try {
      const r = await connectApp(a.slug);
      if (r.already) { toast.success(a.how === "none" ? `${a.name} is on. Ask Aurora about it in chat.` : `${a.name} is already connected.`); setBusy(null); void load(true); return; }
      if (r.url) { if (r.key) toast.message(`You'll enter your own ${a.name} key on the next page.`); location.assign(r.url); return; }   // keep the button waiting while the page changes
      setBusy(null);
    } catch (e) {
      setBusy(null);
      if (e instanceof ConnectorError && e.upgrade) onNeedPlan(e.message, "lite");
      else if (e instanceof ConnectorError && e.signin) onSignIn();
      else {
        toast.error(e instanceof Error ? e.message : "Couldn't connect it");
        if (e instanceof ConnectorError && e.unavailable) setFound((f) => f && { ...f, items: f.items.map((x) => x.slug === a.slug ? { ...x, how: "unavailable" } : x) });
      }
    }
  };
  const disconnect = async (a: Card) => {
    if (busy || !window.confirm(`Disconnect ${a.name}? Aurora won't be able to use it any more, and the link is removed from your account.`)) return;
    setBusy(a.slug);
    try { await disconnectApp(a.slug); toast.success(`${a.name} disconnected.`); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Couldn't disconnect it"); }
    finally { setBusy(null); }
  };

  const full = !!view && view.limit !== null && view.count >= view.limit;
  const row = (a: Card) => {
    const waiting = busy === a.slug;
    const linked = a.status === "connected" || a.status === "reconnect";
    return (
      <li key={a.slug} className="aurora-glass rounded-2xl p-3">
        <div className="flex items-start gap-3">
          <Logo slug={a.slug} logo={a.logo} />
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-center gap-2 text-sm font-semibold">{a.name}
              {a.status === "connected" && a.usable && <span className="inline-flex items-center gap-1 rounded-full bg-emerald-400/20 px-2 py-0.5 text-[10px] font-bold text-emerald-200"><Check className="h-3 w-3" />Connected</span>}
              {a.status === "connected" && !a.usable && <span className="rounded-full bg-amber-400/20 px-2 py-0.5 text-[10px] font-bold text-amber-200">Over Free limit</span>}
              {a.status === "reconnect" && <span className="inline-flex items-center gap-1 rounded-full bg-rose-400/20 px-2 py-0.5 text-[10px] font-bold text-rose-200"><AlertTriangle className="h-3 w-3" />Reconnect needed</span>}
              {a.status === "pending" && <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-bold text-white/70">Waiting for sign-in</span>}
              {a.status === "not_connected" && <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] text-white/55">Not connected</span>}
            </span>
            {a.description && <span className="mt-0.5 line-clamp-2 block text-[11px] text-white/60">{a.description}</span>}
            {a.categories && a.categories.length > 0 && <span className="mt-0.5 block text-[10px] text-white/35">{a.categories.join(" · ")}</span>}
            {a.note && <span className="mt-0.5 block text-[11px] text-white/40">{a.note}</span>}
            {!linked && a.how === "key" && <span className="mt-0.5 block text-[11px] text-white/40">You’ll enter your own {a.name} key on Composio’s page.</span>}
            {!linked && a.how === "none" && !a.note && <span className="mt-0.5 block text-[11px] text-white/40">Needs no sign-in.</span>}
            {!linked && a.how === "unavailable" && <span className="mt-0.5 block text-[11px] text-white/40">{a.name} can’t be connected from Aurora AI yet.</span>}
            {a.status === "connected" && !a.usable && <span className="mt-0.5 block text-[11px] text-amber-200/80">Your Free plan uses the first 10 apps you connected. Upgrade to use this one too.</span>}
          </span>
        </div>
        <div className="mt-2 flex justify-end gap-2">
          {linked ? <>
            {a.status === "reconnect" && <button onClick={() => void connect(a)} disabled={!!busy || !view?.configured} className={goBtn}>{waiting && <Loader2 className="h-3 w-3 animate-spin" />}Reconnect</button>}
            <button onClick={() => void disconnect(a)} disabled={!!busy || !view?.configured} className={linkBtn}>{waiting && a.status !== "reconnect" && <Loader2 className="h-3 w-3 animate-spin" />}{a.how === "none" ? "Turn off" : "Disconnect"}</button>
          </> : a.how === "unavailable" ? (
            <button disabled className={linkBtn}>Not available yet</button>
          ) : (
            <button onClick={() => full && a.status !== "pending" ? onNeedPlan(`The Free plan includes ${view!.limit} connected apps. Upgrade to connect more, or disconnect one first.`, "lite") : void connect(a)} disabled={!!busy || !view?.configured}
              className={goBtn}>{waiting && <Loader2 className="h-3 w-3 animate-spin" />}{a.status === "pending" ? "Try again" : a.how === "none" ? "Turn on" : "Connect"}</button>
          )}
        </div>
      </li>
    );
  };

  const limitText = view && view.limit !== null ? `${Math.min(view.count, view.limit)} of ${view.limit} apps on the Free plan` : view ? "No limit on your plan" : "";
  const q = query.trim();
  const others = (found?.items ?? []).filter((c) => q || !mine.has(c.slug)).map(withState);
  const shownTotal = found ? found.total ?? found.items.length : 0;
  return (
    <div className="fixed inset-0 z-[96] overflow-y-auto bg-[#07061a] text-white">
      <div className="safe-area-top sticky top-0 z-10 bg-[#07061a]/90 px-3 py-3 backdrop-blur">
        <div className="flex items-center gap-3">
          <button onClick={onClose} aria-label="Back" className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10"><ArrowLeft className="h-4 w-4" /></button>
          <h1 className="flex flex-1 items-center gap-2 text-lg font-bold"><Plug className="h-5 w-5 text-cyan-300" />Connectors</h1>
          <button onClick={() => void load()} disabled={loading} aria-label="Check again" className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 disabled:opacity-40"><RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} /></button>
        </div>
        {view?.configured && (
          <label className="mx-auto mt-3 flex max-w-xl items-center gap-2 rounded-full bg-white/10 px-3 py-2">
            <Search className="h-4 w-4 shrink-0 text-white/50" />
            <input value={query} onChange={(e) => setQuery(e.target.value.slice(0, 60))} placeholder="Search apps, like HubSpot or Trello" aria-label="Search apps" type="search"
              className="min-w-0 flex-1 bg-transparent text-sm text-white placeholder:text-white/40 focus:outline-none" enterKeyHint="search" />
            {searching && <Loader2 className="h-4 w-4 shrink-0 animate-spin text-white/50" />}
            {query && <button onClick={() => setQuery("")} aria-label="Clear search" className="rounded-full p-0.5 text-white/60"><X className="h-4 w-4" /></button>}
          </label>
        )}
      </div>
      <div className="mx-auto max-w-xl space-y-3 px-3 pb-10">
        {!q && <p className="rounded-2xl bg-white/5 p-3 text-[12px] leading-relaxed text-white/70">
          Connect your apps and ask Aurora things like “summarise my latest emails” or “what’s on my calendar tomorrow”. Aurora only reads them when your question needs it. Before anything is sent, created, changed or deleted, Aurora shows you exactly what will happen and waits for you to press Confirm.
        </p>}
        {view && !view.configured && <p role="status" className="rounded-2xl border border-amber-400/30 bg-amber-500/10 p-3 text-xs text-amber-100">Connectors are being set up. You’ll be able to connect apps here very soon.</p>}
        {view && <div className="flex items-center justify-between px-1 text-[11px] text-white/55">
          <span>{limitText}</span>
          {view.limit !== null && <button onClick={() => onNeedPlan("Paid plans connect as many apps as you like.", "lite")} className="flex items-center gap-1 font-semibold text-fuchsia-300"><Sparkles className="h-3 w-3" />Unlimited apps</button>}
        </div>}
        {loading && !view ? <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin text-white/60" /></div> : <>
          {!q && <>
            <h2 className="px-1 pt-1 text-xs font-bold uppercase tracking-wide text-white/50">Your apps</h2>
            <ul className="space-y-2">{(view?.apps ?? []).map((a) => row(a))}</ul>
          </>}
          {view?.configured && <>
            <h2 className="px-1 pt-2 text-xs font-bold uppercase tracking-wide text-white/50">
              {q ? (found?.q === q && !searching ? `${shownTotal} app${shownTotal === 1 ? "" : "s"} for “${q}”` : `Searching for “${q}”…`) : `All apps${found?.total ? ` (${found.total})` : ""}`}
            </h2>
            {catalogError && <p role="alert" className="rounded-2xl border border-rose-400/30 bg-rose-500/10 p-3 text-xs text-rose-100">{catalogError} <button onClick={() => void fetchPage(q)} className="font-semibold underline">Try again</button></p>}
            {q && found?.q === q && !searching && !found.items.length && !catalogError && <p className="px-1 text-xs text-white/55">No app matches “{q}”. Try another name, or what the app does, like “crm” or “invoices”.</p>}
            <ul className="space-y-2">{others.map((a) => row(a))}</ul>
            {found?.next && found.q === q && (
              <div className="flex justify-center pt-1">
                <button onClick={() => void fetchPage(q, found.next)} disabled={searching} className={linkBtn}>{searching && <Loader2 className="h-3 w-3 animate-spin" />}Show more apps</button>
              </div>
            )}
            {!found && searching && <div className="flex justify-center py-6"><Loader2 className="h-5 w-5 animate-spin text-white/60" /></div>}
          </>}
        </>}
        <p className="px-1 text-[11px] text-white/45">You sign in to each app on its own page; Aurora never sees your password or key. The links are made through Composio and belong to your account only. Disconnect any time here.</p>
      </div>
    </div>
  );
};
export default Connectors;
