/** The bottom panel with its tabs: Piano Roll, Drum Pads, Mixer, Lyrics, AI Generate. Drag its top edge to make it taller. */
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { useEd, type Tab } from "./context";
import PianoRoll from "./PianoRoll";
import DrumPads from "./DrumPads";
import MixerPanel from "./MixerPanel";
import LyricsPanel from "./LyricsPanel";

const AiPanel = lazy(() => import("./AiPanel"));
const TABS: [Tab, string][] = [["piano", "Piano Roll"], ["drums", "Drum Pads"], ["mixer", "Mixer"], ["lyrics", "Lyrics"], ["ai", "AI Generate"]];

export default function BottomPanel() {
  const { tab, setTab } = useEd();
  const [h, setH] = useState(() => Math.round(Math.min(420, Math.max(240, window.innerHeight * 0.4))));
  const drag = useRef<{ y: number; h: number } | null>(null);
  // AI Generate stays open in the background once used, so music still being made lands on the timeline
  const [aiSeen, setAiSeen] = useState(false);
  useEffect(() => { if (tab === "ai") setAiSeen(true); }, [tab]);
  return (
    <section className="flex shrink-0 flex-col border-t border-white/10 bg-[#0f0f15]" style={{ height: h }} aria-label="Editor panels">
      <div role="separator" aria-orientation="horizontal" aria-label="Resize the panel" tabIndex={0}
        className="h-1.5 cursor-ns-resize touch-none bg-white/5 hover:bg-cyan-400/40"
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); drag.current = { y: e.clientY, h }; }}
        onPointerMove={(e) => { if (drag.current) setH(Math.min(window.innerHeight - 160, Math.max(140, drag.current.h + drag.current.y - e.clientY))); }}
        onPointerUp={() => { drag.current = null; }}
        onKeyDown={(e) => { if (e.key === "ArrowUp") setH((x) => Math.min(window.innerHeight - 160, x + 20)); if (e.key === "ArrowDown") setH((x) => Math.max(140, x - 20)); }} />
      <div role="tablist" className="flex shrink-0 gap-0.5 overflow-x-auto border-b border-white/10 px-1">
        {TABS.map(([id, name]) => (
          <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
            className={`whitespace-nowrap border-b-2 px-3 py-1.5 text-xs font-semibold ${tab === id ? "border-cyan-400 text-white" : "border-transparent text-zinc-400 hover:text-zinc-200"}`}>{name}</button>
        ))}
      </div>
      <div role="tabpanel" className="min-h-0 flex-1">
        {tab === "piano" && <PianoRoll />}
        {tab === "drums" && <DrumPads />}
        {tab === "mixer" && <MixerPanel />}
        {tab === "lyrics" && <LyricsPanel />}
        {aiSeen && <div className={tab === "ai" ? "h-full" : "hidden"}><Suspense fallback={<div className="flex h-full items-center justify-center"><Loader2 className="h-4 w-4 animate-spin text-zinc-400" /></div>}><AiPanel /></Suspense></div>}
      </div>
    </section>
  );
}
