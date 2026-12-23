/**
 * Drum pads and the step sequencer. 16 pads made in Web Audio (tap, click, or keys 1-8 and Q, W, E, T, Y, U, I, O (R stays record)), and a 16-step grid. It edits
 * the selected drum clip on the timeline, or the pads' own pattern, which "Add to timeline" puts on a drum track at the
 * playhead. "Record hits" writes the pads you play into the pattern on the nearest step while it plays.
 */
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { CircleDot, Eraser, ListPlus, Play, Square } from "lucide-react";
import { useEd, usePlayhead, usePlaying } from "./context";
import { useStore, mapClip } from "../store";
import { addDrumClip, placeAt, trackOfType } from "../actions";
import { PAD_NAMES, playPad } from "../engine/sounds";
import { emptySteps, PADS, type Doc } from "../types";
import { btn, btnOn } from "./controls";

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "q", "w", "e", "t", "y", "u", "i", "o"];

export default function DrumPads() {
  const ed = useEd();
  const { store, sel, engine } = ed;
  const clips = useStore(store, (s) => s.doc.clips);
  const tracks = useStore(store, (s) => s.doc.tracks);
  const pattern = useStore(store, (s) => s.doc.pattern?.steps) ?? null;
  const clip = clips.find((c) => c.id === sel.clip && c.kind === "drums") ?? null;
  const steps = clip?.steps ?? pattern ?? emptySteps();
  const n = steps[0]?.length ?? 16;
  const playing = usePlaying(engine);
  const [preview, setPreview] = useState(false);
  const [recHits, setRecHits] = useState(false);
  const [lit, setLit] = useState<number | null>(null);
  const before = useRef(0);
  const pos = usePlayhead(engine);
  // the drum track the pads play through: the clip's track, the selected drum-kit track, or the first one
  const outTrack = clip?.track ?? (tracks.find((t) => t.id === sel.track && t.instrument === "kit") ?? tracks.find((t) => t.instrument === "kit") ?? tracks[0])?.id ?? null;

  const setSteps = (fn: (s: number[][]) => number[][], merge?: string) => {
    if (clip) store.doc((d) => mapClip(d, clip.id, (c) => ({ ...c, steps: fn(c.steps ?? emptySteps()) })), merge);
    else store.doc((d) => ({ ...d, pattern: { steps: fn(d.pattern?.steps ?? emptySteps()) } }), merge);
  };
  // which step is playing now (in the clip, or in the previewed pattern)
  const current = (() => {
    if (!playing) return -1;
    if (preview) return Math.floor(pos * 4) % n;
    if (clip) { const t = pos - clip.start; if (t < 0 || t >= clip.length) return -1; return Math.floor((clip.offset + t) * (clip.stepsPerBeat ?? 4)) % n; }
    return Math.floor(pos * 4) % n;
  })();

  const hit = (pad: number, vel = 0.9) => {
    engine.unlock();
    const ch = outTrack ? engine.mixer.channel(outTrack) : null;
    if (!ch) { toast("Add a track to hear the pads."); return; }
    playPad(engine.ctx, ch.input, pad, engine.ctx.currentTime + 0.005, vel);
    setLit(pad); window.setTimeout(() => setLit((l) => l === pad ? null : l), 120);
    if (recHits && playing && current >= 0) {
      // the nearest step to when it was played
      const exact = (preview ? pos * 4 : clip ? (clip.offset + pos - clip.start) * (clip.stepsPerBeat ?? 4) : pos * 4);
      const s = Math.round(exact) % n;
      setSteps((st) => st.map((row, p) => p === pad ? row.map((v, i) => i === s ? vel : v) : row), "rec-hits");
    }
  };
  const hitRef = useRef(hit); hitRef.current = hit;
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT") return;
      const i = KEYS.indexOf(e.key.toLowerCase());
      if (i >= 0) { e.preventDefault(); e.stopPropagation(); hitRef.current(i); }
    };
    addEventListener("keydown", k, true);
    return () => removeEventListener("keydown", k, true);
  }, []);

  const startPreview = () => {
    if (!outTrack) { toast("Add a drum track first."); return; }
    before.current = engine.transport.playing ? engine.transport.position() : engine.transport.position();
    const len = n / 4;
    const virtual = (): Doc => {
      const d = store.state.doc;
      const s = (clip ? d.clips.find((c) => c.id === clip.id)?.steps : d.pattern?.steps) ?? emptySteps();
      return { ...d, loop: { on: true, start: 0, end: len }, clips: [{ id: "preview", track: outTrack, kind: "drums", name: "Preview", start: 0, length: len, offset: 0, loop: true, fadeIn: 0, fadeOut: 0, gain: 1, steps: s, stepsPerBeat: 4 }] };
    };
    void engine.transport.play(0, virtual);
    setPreview(true);
  };
  const stopPreview = () => { engine.transport.stop(before.current); setPreview(false); };
  useEffect(() => () => { if (engine.transport.patternMode) engine.transport.stop(before.current); }, [engine]);
  useEffect(() => { if (!playing) setPreview(false); }, [playing]);

  const addToTimeline = () => {
    const tr = tracks.find((t) => t.id === outTrack && t.instrument === "kit")?.id ?? trackOfType(store, "drums");
    if (!steps.some((r) => r.some((v) => v > 0))) { toast("Turn on some steps first."); return; }
    if (preview) stopPreview();
    const id = addDrumClip(store, tr, placeAt(store.state.doc, engine.transport.position()), steps);
    ed.select(tr, id);
    toast.success("Pattern added to the timeline.");
  };

  return (
    <div className="flex h-full min-h-0 flex-col gap-2 overflow-auto p-2 lg:flex-row">
      <div className="grid shrink-0 grid-cols-4 gap-1.5 self-start" style={{ width: 236 }}>
        {PAD_NAMES.map((name, i) => (
          <button key={name} onPointerDown={(e) => { e.preventDefault(); hit(i, e.shiftKey ? 1 : 0.85); }} aria-label={`${name} pad (key ${KEYS[i].toUpperCase()})`}
            className={`flex h-14 flex-col items-center justify-center rounded-lg border text-[10px] font-semibold transition-colors ${lit === i ? "border-amber-200 bg-amber-400 text-black" : "border-white/10 bg-gradient-to-b from-zinc-700 to-zinc-800 text-zinc-200 hover:from-zinc-600"}`}>
            {name}<span className="text-[9px] font-normal opacity-60">{KEYS[i].toUpperCase()}</span>
          </button>
        ))}
      </div>
      <div className="min-w-0 flex-1">
        <div className="mb-1 flex flex-wrap items-center gap-1 text-[11px] text-zinc-400">
          <span className="mr-1 font-semibold text-zinc-200">{clip ? `Editing “${clip.name}” on the timeline` : "Pads pattern"}</span>
          {preview ? <button className={`${btn} ${btnOn}`} onClick={stopPreview}><Square className="h-3.5 w-3.5" />Stop</button>
            : <button className={btn} onClick={startPreview}><Play className="h-3.5 w-3.5" />Play pattern</button>}
          <button className={`${btn} ${recHits ? "bg-rose-500/30 text-rose-100" : ""}`} aria-pressed={recHits} onClick={() => setRecHits((r) => !r)} title="While it plays, the pads you hit are written into the pattern"><CircleDot className="h-3.5 w-3.5" />Record hits</button>
          <button className={btn} onClick={() => setSteps(() => emptySteps(n))}><Eraser className="h-3.5 w-3.5" />Clear</button>
          {!clip && <button className={`${btn} bg-white/10`} onClick={addToTimeline}><ListPlus className="h-3.5 w-3.5" />Add to timeline</button>}
          <span className="ml-auto text-[10px] text-zinc-500">Click a step. Shift-click: accent. Alt-click: soft.</span>
        </div>
        <div className="overflow-x-auto">
          <table className="border-separate border-spacing-0.5"><tbody>
            {steps.slice(0, PADS).map((row, p) => (
              <tr key={p}>
                <th className="w-16 truncate pr-1 text-right text-[10px] font-normal text-zinc-400">{PAD_NAMES[p]}</th>
                {row.map((v, s) => (
                  <td key={s}>
                    <button aria-label={`${PAD_NAMES[p]} step ${s + 1}${v ? " on" : ""}`} aria-pressed={v > 0}
                      onClick={(e) => setSteps((st) => st.map((r, i) => i === p ? r.map((x, j) => j === s ? (x > 0 && !e.shiftKey && !e.altKey ? 0 : e.shiftKey ? 1 : e.altKey ? 0.45 : 0.8) : x) : r))}
                      className={`block h-4 w-5 rounded-sm ${s % 4 === 0 ? "ml-0.5" : ""} ${s === current ? "ring-1 ring-cyan-300" : ""}`}
                      style={{ background: v > 0 ? `rgba(245,158,11,${0.35 + v * 0.65})` : s % 8 < 4 ? "#27272f" : "#1e1e25" }} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody></table>
        </div>
      </div>
    </div>
  );
}
