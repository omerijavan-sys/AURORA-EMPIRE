import { useState } from "react";
import { AlertTriangle, Check, Loader2, ShieldCheck, X } from "lucide-react";
import { argLabel, argValue, cancelAction, confirmAction, ConnectorError, type PendingAction } from "./connectors";

export type ActionState = "waiting" | "running" | "done" | "cancelled" | "failed";

/**
 * Something Aurora prepared in one of the person's apps (an email, an event, an issue, a message). It shows exactly what
 * will be sent, every field, and nothing happens until they press Confirm. Cancel throws it away.
 */
export default function ActionCard({ action, state, note, onState }: { action: PendingAction; state: ActionState; note?: string; onState: (s: ActionState, note?: string) => void }) {
  const [busy, setBusy] = useState(false);
  const run = async (yes: boolean) => {
    if (busy || state !== "waiting") return;
    setBusy(true);
    if (yes) onState("running");
    try {
      if (yes) { const r = await confirmAction(action.id); onState(r.ok ? "done" : "failed", r.ok ? `Done: ${r.summary}.` : "It didn't go through."); }
      else { await cancelAction(action.id); onState("cancelled", "Cancelled. Nothing was sent."); }
    } catch (e) {
      onState(yes ? "failed" : "waiting", e instanceof ConnectorError && e.reconnect ? `${e.message} Open Connectors to reconnect ${action.app}.` : e instanceof Error ? e.message : "Something went wrong.");
    } finally { setBusy(false); }
  };
  const args = Object.entries(action.arguments ?? {}).filter(([, v]) => v !== null && v !== undefined && v !== "");
  return (
    <div className="mt-2 rounded-2xl border border-cyan-300/30 bg-cyan-400/5 p-3 text-left" role="group" aria-label={`Confirm: ${action.summary}`}>
      <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-cyan-200"><ShieldCheck className="h-3.5 w-3.5" />{action.app} · needs your OK</p>
      <p className="mt-1 text-sm font-semibold">{action.summary}</p>
      {args.length > 0 && (
        <dl className="mt-2 max-h-60 space-y-1 overflow-y-auto rounded-xl bg-black/20 p-2 text-[12px]">
          {args.map(([k, v]) => (
            <div key={k} className="grid grid-cols-[5.5rem_1fr] gap-2"><dt className="text-white/50">{argLabel(k)}</dt><dd className="whitespace-pre-wrap break-words text-white/90">{argValue(v)}</dd></div>
          ))}
        </dl>
      )}
      {state === "waiting" && (
        <div className="mt-2 flex justify-end gap-2">
          <button onClick={() => void run(false)} disabled={busy} className="inline-flex items-center gap-1 rounded-full bg-white/10 px-3 py-1.5 text-xs font-semibold disabled:opacity-40"><X className="h-3.5 w-3.5" />Cancel</button>
          <button onClick={() => void run(true)} disabled={busy} className="inline-flex items-center gap-1 rounded-full bg-gradient-to-r from-cyan-400 to-fuchsia-500 px-3 py-1.5 text-xs font-bold text-black disabled:opacity-40">{busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}Confirm</button>
        </div>
      )}
      {state === "running" && <p className="mt-2 flex items-center gap-1.5 text-xs text-white/70"><Loader2 className="h-3.5 w-3.5 animate-spin" />Working on it…</p>}
      {state === "done" && <p className="mt-2 flex items-center gap-1.5 text-xs text-emerald-200"><Check className="h-3.5 w-3.5" />{note}</p>}
      {state === "cancelled" && <p className="mt-2 text-xs text-white/60">{note}</p>}
      {state === "failed" && <p className="mt-2 flex items-start gap-1.5 text-xs text-rose-200"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />{note}</p>}
      {state === "waiting" && note && <p className="mt-1 text-xs text-rose-200">{note}</p>}
    </div>
  );
}
