import { useEffect, useState } from "react";
import { ShieldAlert, ShieldCheck, X, Loader2, Trash2 } from "lucide-react";
import { ALWAYS_ASK_TEXT, TOOLS } from "../tools";
import { canAlwaysAllow, MODES, type Mode } from "../permissions";
import type { LogRow, ToolRun } from "../store";
import { ghost, iconBtn, panel, primary, timeAgo } from "./kit";

/** The popup before a step that needs a yes: Allow, Deny, or Always allow for this project. */
export function PermissionDialog({ run, mode, onAnswer }: { run: ToolRun; mode: Mode; onAnswer: (a: "allow" | "deny" | "always") => void }) {
  const always = TOOLS[run.name].kind === "always";
  const details = [...Object.entries(run.attrs).map(([k, v]) => `${k}: ${v}`), run.body ? `\n${run.body.slice(0, 1500)}` : ""].filter(Boolean).join("\n");
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === "Escape") onAnswer("deny"); }; window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [onAnswer]);
  return (
    <div className="fixed inset-0 z-[95] flex items-end justify-center bg-black/60 p-3 sm:items-center" role="dialog" aria-modal="true" aria-label="Aurora asks for permission">
      <div className="w-full max-w-md rounded-3xl border border-white/15 bg-[#120f2e] p-4 text-white shadow-2xl">
        <div className="flex items-center gap-2">{always ? <ShieldAlert className="h-5 w-5 text-amber-300" /> : <ShieldCheck className="h-5 w-5 text-cyan-300" />}<p className="font-semibold">Aurora wants to: {run.summary}</p></div>
        <p className="mt-1 text-xs text-white/60">{always ? "This kind of step always asks first, in every permission mode." : `You’re in ${MODES.find((m) => m.id === mode)?.name}, so Aurora asks before every step.`}</p>
        {details && <pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap rounded-xl bg-black/40 p-2 font-mono text-[11px] text-white/80">{details}</pre>}
        <div className="mt-3 flex flex-wrap justify-end gap-2">
          <button onClick={() => onAnswer("deny")} className={ghost}>Deny</button>
          {canAlwaysAllow(run.name) && <button onClick={() => onAnswer("always")} className={ghost}>Always allow for this project</button>}
          <button autoFocus onClick={() => onAnswer("allow")} className={primary}>Allow</button>
        </div>
      </div>
    </div>
  );
}

/** Workspace settings: the permission mode, what is always allowed, and the permission history. */
export function SettingsSheet(p: {
  mode: Mode; setMode: (m: Mode) => void; rules: string[]; removeRule: (t: string) => void; loadLog: () => Promise<LogRow[]>; onClose: () => void; where: string;
  projectName: string; deleteProject: () => void;
}) {
  const [log, setLog] = useState<LogRow[] | null>(null);
  useEffect(() => { void p.loadLog().then(setLog).catch(() => setLog([])); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="fixed inset-0 z-[92] flex justify-end bg-black/50" onClick={p.onClose}>
      <aside onClick={(e) => e.stopPropagation()} className="safe-area-top flex h-full w-[min(26rem,100vw)] flex-col bg-[#0d0b24] text-white shadow-2xl">
        <div className="flex items-center gap-2 px-4 pt-4"><p className="font-semibold">Workspace settings</p><button onClick={p.onClose} aria-label="Close" className={`${iconBtn} ml-auto`}><X className="h-4 w-4" /></button></div>
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4 text-xs">
          <section>
            <p className="mb-1.5 font-semibold">Permission mode</p>
            {MODES.map((m) => (
              <label key={m.id} className={`mb-1.5 flex cursor-pointer gap-2 rounded-2xl border p-3 ${p.mode === m.id ? "border-cyan-300/60 bg-cyan-400/10" : "border-white/10 bg-white/[0.04]"}`}>
                <input type="radio" name="ws-mode" checked={p.mode === m.id} onChange={() => p.setMode(m.id)} className="mt-0.5" />
                <span><b className="block text-sm">{m.name}{m.id === "safe" ? " (default)" : ""}</b><span className="text-white/60">{m.about}</span></span>
              </label>
            ))}
            <div className={`${panel} mt-2 p-3`}>
              <p className="flex items-center gap-1 font-semibold text-amber-100"><ShieldAlert className="h-3.5 w-3.5" />Always asks, even in Full Auto</p>
              <ul className="mt-1 list-disc pl-4 text-white/65">{ALWAYS_ASK_TEXT.map((t) => <li key={t}>{t}</li>)}</ul>
            </div>
          </section>
          <section>
            <p className="mb-1 font-semibold">Always allowed in this project</p>
            {p.rules.length ? p.rules.map((r) => <div key={r} className="flex items-center gap-2 py-0.5"><span className="min-w-0 flex-1">{TOOLS[r as keyof typeof TOOLS]?.label ?? r}</span><button onClick={() => p.removeRule(r)} className="text-[11px] text-cyan-300 underline">Remove</button></div>)
              : <p className="text-white/50">Nothing yet. “Always allow for this project” in a permission popup adds a step here.</p>}
          </section>
          <section>
            <p className="mb-1 font-semibold">Permission history</p>
            {log === null ? <Loader2 className="h-4 w-4 animate-spin text-white/50" /> : log.length ? (
              <div className="space-y-1">{log.map((l) => (
                <p key={l.id} className="flex gap-2"><span className="w-16 shrink-0 text-white/40">{timeAgo(l.created_at)}</span>
                  <span className={`w-16 shrink-0 ${l.decision === "denied" ? "text-rose-300" : l.decision === "auto" || l.decision === "rule" ? "text-white/50" : "text-emerald-200"}`}>{l.decision === "auto" ? "ran" : l.decision === "rule" ? "by rule" : l.decision}</span>
                  <span className="min-w-0 flex-1 truncate text-white/75" title={l.summary}>{l.summary}</span></p>
              ))}</div>
            ) : <p className="text-white/50">No steps yet.</p>}
          </section>
          <section className="border-t border-white/10 pt-3">
            <p className="text-white/50">{p.where === "device" ? "This project is saved on this device until the Workspace’s server part is switched on." : "Saved to your Aurora AI account. Only you can open it."}</p>
            <button onClick={p.deleteProject} className="mt-2 flex items-center gap-1 text-rose-300 underline"><Trash2 className="h-3.5 w-3.5" />Delete “{p.projectName}”</button>
          </section>
        </div>
      </aside>
    </div>
  );
}
