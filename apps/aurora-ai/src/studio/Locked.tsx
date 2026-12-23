/** What Free and Lite members see: a preview of Astria Studio (a picture of it, nothing works) and Upgrade to Pro. */
import { Lock, Mic, Music2, Piano, SlidersHorizontal, Sparkles, Download, Drum } from "lucide-react";

const FEATURES: [typeof Mic, string][] = [
  [Piano, "Piano roll and channel rack"], [Drum, "16 drum pads and a step sequencer"], [SlidersHorizontal, "Mixer with EQ, reverb, delay and compressor"],
  [Mic, "Record your vocals with the microphone"], [Sparkles, "Lyria and Astria Music AI generation"], [Download, "Export your mix as WAV"],
];

export default function Locked({ signedIn, onUpgrade, onSignIn, onBack }: { signedIn: boolean; onUpgrade: () => void; onSignIn: () => void; onBack: () => void }) {
  return (
    <div className="relative flex h-full flex-col items-center overflow-auto px-4 py-8">
      {/* a drawing of the studio, blurred: not a working control */}
      <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden opacity-40 blur-[2px]">
        <div className="mx-auto mt-16 grid max-w-5xl grid-cols-[160px_1fr] gap-px">
          {["#f472b6", "#f59e0b", "#22d3ee", "#a78bfa", "#34d399", "#fb7185"].map((c, i) => (
            <div key={c} className="contents">
              <div className="h-14 border-l-4 bg-zinc-900" style={{ borderColor: c }} />
              <div className="relative h-14 bg-zinc-950">
                {[0, 1, 2].map((k) => <div key={k} className="absolute inset-y-2 rounded" style={{ left: `${(i * 7 + k * 31) % 70}%`, width: `${12 + ((i + k) % 3) * 8}%`, background: `${c}55`, border: `1px solid ${c}` }} />)}
              </div>
            </div>
          ))}
        </div>
      </div>
      <div className="relative z-10 mt-6 w-full max-w-md rounded-2xl border border-white/10 bg-[#111118]/95 p-6 text-center shadow-2xl">
        <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-gradient-to-br from-cyan-400 to-fuchsia-500"><Lock className="h-5 w-5 text-black" /></div>
        <h2 className="text-xl font-black text-white">Astria Studio</h2>
        <p className="mt-1 text-sm text-zinc-300">A full music studio in Aurora AI. It comes with Aurora AI <b>Pro</b>, Ultra and Max.</p>
        <ul className="mt-4 space-y-1.5 text-left text-sm text-zinc-300">
          {FEATURES.map(([Icon, t]) => <li key={t} className="flex items-center gap-2"><Icon className="h-4 w-4 text-cyan-300" />{t}</li>)}
        </ul>
        {signedIn
          ? <button onClick={onUpgrade} className="mt-5 flex w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-cyan-400 to-fuchsia-500 py-2.5 text-sm font-bold text-black"><Music2 className="h-4 w-4" />Upgrade to Pro</button>
          : <button onClick={onSignIn} className="mt-5 w-full rounded-full bg-gradient-to-r from-cyan-400 to-fuchsia-500 py-2.5 text-sm font-bold text-black">Sign in</button>}
        <button onClick={onBack} className="mt-2 w-full rounded-full py-2 text-sm text-zinc-400 hover:text-white">Back to Aurora</button>
      </div>
    </div>
  );
}
