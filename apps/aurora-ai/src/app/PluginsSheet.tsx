import { createPortal } from "react-dom";
import { Puzzle, X } from "lucide-react";
import { useSettings } from "./settings";
import { PLUGINS, setPlugin } from "./plugins";

/** Every plugin with a switch. Used in Settings and in the chat's 📎 menu. */
export function PluginList({ guest, onSignIn }: { guest?: boolean; onSignIn?: () => void }) {
  const s = useSettings();
  const off = new Set(s.pluginsOff ?? []);
  return (
    <div className="space-y-2">
      {guest && <p className="rounded-xl bg-white/5 p-2 text-[11px] text-white/70">Plugins work when you’re signed in. <button type="button" onClick={onSignIn} className="font-semibold text-cyan-300 underline">Sign in free</button></p>}
      <ul className="space-y-1.5">
        {PLUGINS.map((p) => {
          const on = !off.has(p.id);
          return (
            <li key={p.id} className="flex items-start gap-3 rounded-xl bg-white/5 p-2.5">
              <span className="text-xl leading-none" aria-hidden>{p.emoji}</span>
              <span className="min-w-0 flex-1 text-sm">
                <span className="font-semibold">{p.name}</span>
                <span className="block text-[11px] text-white/60">{p.blurb}</span>
                <span className="block text-[11px] italic text-white/40">Try: “{p.example}”</span>
              </span>
              <button type="button" role="switch" aria-checked={on} aria-label={p.name} disabled={guest} onClick={() => setPlugin(p.id, !on)}
                className={`relative mt-1 h-6 w-11 shrink-0 rounded-full transition-colors disabled:opacity-40 ${on ? "bg-gradient-to-r from-cyan-400 to-fuchsia-500" : "bg-white/20"}`}>
                <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white transition-all ${on ? "left-[1.375rem]" : "left-0.5"}`} />
              </button>
            </li>
          );
        })}
      </ul>
      <p className="text-[11px] text-white/45">When your question needs one, Aurora uses it by itself and shows which plugin helped under the answer. Only the words needed for the lookup leave your device.</p>
    </div>
  );
}

export default function PluginsSheet({ onClose, guest, onSignIn }: { onClose: () => void; guest?: boolean; onSignIn?: () => void }) {
  return createPortal(
    <div className="fixed inset-0 z-[115] flex items-end justify-center bg-black/70 backdrop-blur-sm sm:items-center" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label="Plugins" onClick={(e) => e.stopPropagation()}
        className="safe-area-bottom max-h-[88vh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-white/10 bg-[#0d0b24] p-4 text-white sm:rounded-3xl">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-lg font-bold"><Puzzle className="h-5 w-5 text-cyan-300" />Plugins</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10"><X className="h-4 w-4" /></button>
        </div>
        <PluginList guest={guest} onSignIn={() => { onClose(); onSignIn?.(); }} />
      </div>
    </div>,
    document.body,
  );
}
