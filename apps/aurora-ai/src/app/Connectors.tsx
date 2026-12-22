import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { AlertTriangle, ArrowLeft, Calendar, Check, Github, HardDrive, Loader2, Mail, MessageSquare, NotebookText, Plug, RefreshCw, Sparkles, Hash } from "lucide-react";
import { connectApp, ConnectorError, disconnectApp, refreshConnectors, useConnectors, type ConnectorApp } from "./connectors";
import type { PlanId } from "./plans";

const ICONS: Record<string, typeof Mail> = { gmail: Mail, googlecalendar: Calendar, github: Github, googledrive: HardDrive, slack: Hash, notion: NotebookText, discord: MessageSquare };
const COLORS: Record<string, string> = { gmail: "text-rose-300", googlecalendar: "text-sky-300", github: "text-white", googledrive: "text-amber-300", slack: "text-fuchsia-300", notion: "text-white/80", discord: "text-indigo-300" };
const linkBtn = "inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 text-xs font-semibold disabled:opacity-40";

/** Connectors: link your own apps so Aurora can read them in chat (and act in them after you confirm). */
const Connectors = ({ onClose, onNeedPlan, onSignIn }: { onClose: () => void; onNeedPlan: (why: string, needs?: PlanId) => void; onSignIn: () => void }) => {
  const view = useConnectors();
  const [loading, setLoading] = useState(!view);
  const [busy, setBusy] = useState<string | null>(null);   // the app being connected or disconnected: its buttons wait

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

  const connect = async (a: ConnectorApp) => {
    if (busy) return;
    setBusy(a.slug);
    try {
      const r = await connectApp(a.slug);
      if (r.already) { toast.success(`${a.name} is already connected.`); setBusy(null); return; }
      if (r.url) { location.assign(r.url); return; }   // keep the button waiting while the page changes
      setBusy(null);
    } catch (e) {
      setBusy(null);
      if (e instanceof ConnectorError && e.upgrade) onNeedPlan(e.message, "lite");
      else if (e instanceof ConnectorError && e.signin) onSignIn();
      else toast.error(e instanceof Error ? e.message : "Couldn't connect it");
    }
  };
  const disconnect = async (a: ConnectorApp) => {
    if (busy || !window.confirm(`Disconnect ${a.name}? Aurora won't be able to read it any more, and the link is removed from your account.`)) return;
    setBusy(a.slug);
    try { await disconnectApp(a.slug); toast.success(`${a.name} disconnected.`); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Couldn't disconnect it"); }
    finally { setBusy(null); }
  };

  const limitText = view && view.limit !== null ? `${Math.min(view.count, view.limit)} of ${view.limit} apps on the Free plan` : view ? "No limit on your plan" : "";
  return (
    <div className="fixed inset-0 z-[96] overflow-y-auto bg-[#07061a] text-white">
      <div className="safe-area-top sticky top-0 z-10 flex items-center gap-3 bg-[#07061a]/90 px-3 py-3 backdrop-blur">
        <button onClick={onClose} aria-label="Back" className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10"><ArrowLeft className="h-4 w-4" /></button>
        <h1 className="flex flex-1 items-center gap-2 text-lg font-bold"><Plug className="h-5 w-5 text-cyan-300" />Connectors</h1>
        <button onClick={() => void load()} disabled={loading} aria-label="Check again" className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 disabled:opacity-40"><RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} /></button>
      </div>
      <div className="mx-auto max-w-xl space-y-3 px-3 pb-10">
        <p className="rounded-2xl bg-white/5 p-3 text-[12px] leading-relaxed text-white/70">
          Connect your apps and ask Aurora things like “summarise my latest emails” or “what’s on my calendar tomorrow”. Aurora only reads them when your question needs it. Before anything is sent, created or posted, Aurora shows you exactly what will happen and waits for you to press Confirm.
        </p>
        {view && !view.configured && <p role="status" className="rounded-2xl border border-amber-400/30 bg-amber-500/10 p-3 text-xs text-amber-100">Connectors are being set up. You’ll be able to connect apps here very soon.</p>}
        {view && <div className="flex items-center justify-between px-1 text-[11px] text-white/55">
          <span>{limitText}</span>
          {view.limit !== null && <button onClick={() => onNeedPlan("Paid plans connect as many apps as you like.", "lite")} className="flex items-center gap-1 font-semibold text-fuchsia-300"><Sparkles className="h-3 w-3" />Unlimited apps</button>}
        </div>}
        {loading && !view ? <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin text-white/60" /></div> : (
          <ul className="space-y-2">
            {(view?.apps ?? []).map((a) => {
              const Icon = ICONS[a.slug] ?? Plug;
              const waiting = busy === a.slug;
              const full = view!.limit !== null && view!.count >= view!.limit && a.status === "not_connected";
              return (
                <li key={a.slug} className="aurora-glass rounded-2xl p-3">
                  <div className="flex items-start gap-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/10"><Icon className={`h-5 w-5 ${COLORS[a.slug] ?? ""}`} /></span>
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-2 text-sm font-semibold">{a.name}
                        {a.status === "connected" && a.usable && <span className="inline-flex items-center gap-1 rounded-full bg-emerald-400/20 px-2 py-0.5 text-[10px] font-bold text-emerald-200"><Check className="h-3 w-3" />Connected</span>}
                        {a.status === "connected" && !a.usable && <span className="rounded-full bg-amber-400/20 px-2 py-0.5 text-[10px] font-bold text-amber-200">Over Free limit</span>}
                        {a.status === "reconnect" && <span className="inline-flex items-center gap-1 rounded-full bg-rose-400/20 px-2 py-0.5 text-[10px] font-bold text-rose-200"><AlertTriangle className="h-3 w-3" />Reconnect needed</span>}
                        {a.status === "pending" && <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-bold text-white/70">Waiting for sign-in</span>}
                        {a.status === "not_connected" && <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] text-white/55">Not connected</span>}
                      </span>
                      <span className="mt-0.5 block text-[11px] text-white/60">{a.description}</span>
                      {a.note && <span className="mt-0.5 block text-[11px] text-white/40">{a.note}</span>}
                      {a.status === "connected" && !a.usable && <span className="mt-0.5 block text-[11px] text-amber-200/80">Your Free plan uses the first 2 apps you connected. Upgrade to use this one too.</span>}
                    </span>
                  </div>
                  <div className="mt-2 flex justify-end gap-2">
                    {a.status === "connected" || a.status === "reconnect" ? <>
                      {a.status === "reconnect" && <button onClick={() => void connect(a)} disabled={!!busy || !view?.configured} className={`${linkBtn} bg-gradient-to-r from-cyan-400 to-fuchsia-500 text-black`}>{waiting && <Loader2 className="h-3 w-3 animate-spin" />}Reconnect</button>}
                      <button onClick={() => void disconnect(a)} disabled={!!busy || !view?.configured} className={linkBtn}>{waiting && a.status !== "reconnect" && <Loader2 className="h-3 w-3 animate-spin" />}Disconnect</button>
                    </> : (
                      <button onClick={() => full ? onNeedPlan(`The Free plan includes ${view!.limit} connected apps. Upgrade to connect more, or disconnect one first.`, "lite") : void connect(a)} disabled={!!busy || !view?.configured}
                        className={`${linkBtn} bg-gradient-to-r from-cyan-400 to-fuchsia-500 text-black`}>{waiting && <Loader2 className="h-3 w-3 animate-spin" />}{a.status === "pending" ? "Try again" : "Connect"}</button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        <p className="px-1 text-[11px] text-white/45">You sign in to each app on its own page; Aurora never sees your password. The links are made through Composio and belong to your account only. Disconnect any time here.</p>
      </div>
    </div>
  );
};
export default Connectors;
