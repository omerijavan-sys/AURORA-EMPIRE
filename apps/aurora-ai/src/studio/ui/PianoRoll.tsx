/**
 * Piano roll for the selected pattern clip: click the grid to add a note (drag to set its length), drag a note to move it,
 * drag its right edge to resize, double-click or right-click to delete. Velocity bars below. Notes in the project's key
 * and scale are shaded. Every change plays through the track's instrument and mixer channel.
 */
import { useEffect, useMemo, useRef, useState, type PointerEvent as RPE } from "react";
import { Eraser, Grid3x3, Music2 } from "lucide-react";
import { useEd, usePlayhead } from "./context";
import { useStore, mapClip } from "../store";
import { addNotesClip, placeAt } from "../actions";
import { inScale, noteName, snap, quantize, beatsPerBar, contentLength } from "../theory";
import { playNote, PAD_MIDI, PAD_NAMES } from "../engine/sounds";
import type { Clip, Note } from "../types";
import { field, btn } from "./controls";

const LO = 24, HI = 96, RH = 14, VEL = 56;
const LENS: [number, string][] = [[0.125, "1/32"], [0.25, "1/16"], [0.5, "1/8"], [1, "1/4"], [2, "1/2"], [4, "1 bar"]];

export default function PianoRoll() {
  const ed = useEd();
  const { store, sel, engine } = ed;
  const clips = useStore(store, (s) => s.doc.clips);
  const tracks = useStore(store, (s) => s.doc.tracks);
  const key = useStore(store, (s) => s.key_root), scale = useStore(store, (s) => s.scale), ts = useStore(store, (s) => s.time_sig);
  const clip = clips.find((c) => c.id === sel.clip && c.kind === "notes") ?? null;
  const track = tracks.find((t) => t.id === (clip?.track ?? sel.track)) ?? null;
  const [grid, setGrid] = useState(0.25);
  const [noteLen, setNoteLen] = useState(0.5);
  const [px, setPx] = useState(64);
  const scroll = useRef<HTMLDivElement>(null);

  // start scrolled to the notes (or middle C)
  useEffect(() => {
    const el = scroll.current; if (!el) return;
    const ps = clip?.notes?.map((n) => n.p) ?? [];
    const mid = ps.length ? (Math.max(...ps) + Math.min(...ps)) / 2 : 62;
    el.scrollTop = Math.max(0, (HI - mid) * RH - el.clientHeight / 2);
  }, [clip?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!track) return <Empty text="Select a track or a pattern clip to draw notes." />;
  if (!clip) {
    const canDraw = track.instrument !== "none";
    return (
      <Empty text={canDraw ? `No pattern selected on ${track.name}.` : `${track.name} plays audio only. Choose an instrument for it in the channel rack to draw notes.`}>
        {canDraw && <button className={`${btn} bg-white/10`} onClick={() => { const id = addNotesClip(store, track.id, placeAt(store.state.doc, engine.transport.position())); ed.select(track.id, id); }}>
          <Music2 className="h-3.5 w-3.5" />New pattern at the playhead</button>}
      </Empty>
    );
  }

  const len = contentLength(clip);
  const bar = beatsPerBar(ts);
  const width = len * px;
  const notes = clip.notes ?? [];
  const kit = track.instrument === "kit";
  const audition = (p: number, v = 0.8) => {
    engine.unlock();
    const ch = engine.mixer.channel(track.id);
    if (ch) playNote(engine.ctx, ch.input, track.instrument === "none" ? "keys" : track.instrument, p, engine.ctx.currentTime + 0.01, 0.3, v);
  };
  const setNotes = (fn: (n: Note[]) => Note[], merge?: string) => store.doc((d) => mapClip(d, clip.id, (c) => ({ ...c, notes: fn(c.notes ?? []) })), merge);
  const setLen = (bars: number) => store.doc((d) => mapClip(d, clip.id, (c) => ({ ...c, contentLength: bars * bar, notes: (c.notes ?? []).filter((n) => n.s < bars * bar) })));

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b border-white/10 px-2 py-1 text-[11px] text-zinc-400">
        <span className="font-semibold text-zinc-200">{clip.name} · {track.name}</span>
        <label className="flex items-center gap-1">Grid<select aria-label="Piano roll grid" value={grid} onChange={(e) => setGrid(Number(e.target.value))} className={field}>{LENS.slice(0, 5).map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select></label>
        <label className="flex items-center gap-1">Note<select aria-label="New note length" value={noteLen} onChange={(e) => setNoteLen(Number(e.target.value))} className={field}>{LENS.map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select></label>
        <label className="flex items-center gap-1">Pattern<select aria-label="Pattern length in bars" value={Math.round((len / bar) * 4) / 4} onChange={(e) => setLen(Number(e.target.value))} className={field}>{[1, 2, 4, 8, 16].map((b) => <option key={b} value={b}>{b} bar{b > 1 ? "s" : ""}</option>)}</select></label>
        <button className={btn} onClick={() => setNotes((n) => quantize(n, grid))} title="Move every note onto the grid"><Grid3x3 className="h-3.5 w-3.5" />Quantize</button>
        <button className={btn} disabled={!notes.length} onClick={() => { if (window.confirm("Remove every note in this pattern? You can undo this.")) setNotes(() => []); }}><Eraser className="h-3.5 w-3.5" />Clear</button>
        <label className="ml-auto flex items-center gap-1">Zoom<input type="range" min={24} max={160} value={px} onChange={(e) => setPx(Number(e.target.value))} className="w-20 accent-cyan-400" /></label>
      </div>
      <div ref={scroll} className="relative min-h-0 flex-1 overflow-auto">
        <div className="flex" style={{ width: width + 56 }}>
          {/* keys */}
          <div className="sticky left-0 z-10 w-14 shrink-0 bg-[#0f0f14]">
            {rows().map((p) => {
              const black = [1, 3, 6, 8, 10].includes(p % 12);
              const label = kit && PAD_MIDI.includes(p) ? PAD_NAMES[PAD_MIDI.indexOf(p)] : p % 12 === 0 ? noteName(p) : "";
              return <button key={p} onPointerDown={() => audition(p)} aria-label={`Play ${noteName(p)}`} style={{ height: RH }}
                className={`block w-full border-b border-black/40 pr-1 text-right text-[8px] leading-[14px] ${black ? "bg-zinc-800 text-zinc-400" : "bg-zinc-200 text-zinc-700"}`}>{label}</button>;
            })}
          </div>
          <Grid clip={clip} width={width} px={px} grid={grid} noteLen={noteLen} bar={bar} keyRoot={key} scale={scale} kit={kit} audition={audition} setNotes={setNotes} />
        </div>
        <Velocity notes={notes} px={px} width={width} setNotes={setNotes} color={track.color} />
      </div>
    </div>
  );
}

const rows = () => Array.from({ length: HI - LO + 1 }, (_, i) => HI - i);

function Empty({ text, children }: { text: string; children?: React.ReactNode }) {
  return <div className="flex h-full flex-col items-center justify-center gap-2 p-4 text-center text-xs text-zinc-400"><p className="max-w-sm">{text}</p>{children}</div>;
}

function Grid({ clip, width, px, grid, noteLen, bar, keyRoot, scale, kit, audition, setNotes }: {
  clip: Clip; width: number; px: number; grid: number; noteLen: number; bar: number; keyRoot: string; scale: string; kit: boolean;
  audition: (p: number, v?: number) => void; setNotes: (fn: (n: Note[]) => Note[], merge?: string) => void;
}) {
  const { engine } = useEd();
  const notes = clip.notes ?? [];
  const len = contentLength(clip);
  const drag = useRef<{ i: number; mode: "move" | "size"; x: number; y: number; n: Note; key: string } | null>(null);
  const pos = usePlayhead(engine);
  const local = (() => { const t = pos - clip.start; if (t < 0 || t > clip.length) return -1; const l = clip.offset + t; return clip.loop ? l % len : l; })();
  const bg = useMemo(() => `repeating-linear-gradient(90deg, rgba(255,255,255,0.12) 0 1px, transparent 1px ${bar * px}px), repeating-linear-gradient(90deg, rgba(255,255,255,0.05) 0 1px, transparent 1px ${px}px), repeating-linear-gradient(90deg, rgba(255,255,255,0.025) 0 1px, transparent 1px ${Math.max(4, grid * px)}px)`, [bar, px, grid]);
  const at = (e: RPE<HTMLDivElement>) => { const r = e.currentTarget.getBoundingClientRect(); return { b: (e.clientX - r.left) / px, p: HI - Math.floor((e.clientY - r.top) / RH) }; };

  const down = (e: RPE<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const { b, p } = at(e);
    if (b >= len || p < LO || p > HI) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const s = Math.min(len - grid, snap(Math.floor(b / grid) * grid, grid));
    const n: Note = { p, s, l: Math.min(noteLen, len - s), v: 0.8 };
    const key = `pr-${Date.now()}`;
    setNotes((ns) => [...ns, n], key);
    drag.current = { i: notes.length, mode: "size", x: e.clientX, y: e.clientY, n, key };
    audition(p);
  };
  const move = (e: RPE<HTMLDivElement>) => {
    const d = drag.current; if (!d) return;
    const dx = (e.clientX - d.x) / px, dy = Math.round((e.clientY - d.y) / RH);
    let next: Note;
    if (d.mode === "size") next = { ...d.n, l: Math.max(grid, Math.min(len - d.n.s, snap(d.n.l + dx, grid) || grid)) };
    else {
      const s = Math.max(0, Math.min(len - d.n.l, snap(d.n.s + dx, grid)));
      const p = Math.max(LO, Math.min(HI, d.n.p - dy));
      if (p !== (notes[d.i]?.p ?? p)) audition(p, d.n.v);
      next = { ...d.n, s, p };
    }
    setNotes((ns) => ns.map((x, j) => j === d.i ? next : x), d.key);
  };
  const up = () => { drag.current = null; };
  const del = (i: number) => setNotes((ns) => ns.filter((_, j) => j !== i));

  return (
    <div data-testid="piano-grid" className="relative shrink-0 touch-none" style={{ width, height: (HI - LO + 1) * RH }} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onContextMenu={(e) => e.preventDefault()}>
      {rows().map((p, i) => (
        <div key={p} className="pointer-events-none absolute inset-x-0 border-b border-black/30" style={{ top: i * RH, height: RH,
          background: kit ? (PAD_MIDI.includes(p) ? "rgba(245,158,11,0.10)" : "transparent")
            : inScale(p, keyRoot, scale) ? (((p - ["C","C#","D","D#","E","F","F#","G","G#","A","A#","B"].indexOf(keyRoot)) % 12 + 12) % 12 === 0 ? "rgba(34,211,238,0.14)" : "rgba(255,255,255,0.05)") : "rgba(0,0,0,0.25)" }} />
      ))}
      <div className="pointer-events-none absolute inset-0" style={{ backgroundImage: bg }} />
      {notes.map((n, i) => (
        <div key={i} role="button" aria-label={`Note ${noteName(n.p)}`} title={`${noteName(n.p)} · velocity ${Math.round(n.v * 127)}`}
          onPointerDown={(e) => {
            e.stopPropagation();
            if (e.button === 2 || e.ctrlKey && e.altKey) { del(i); return; }
            e.currentTarget.parentElement!.setPointerCapture(e.pointerId);
            const r = e.currentTarget.getBoundingClientRect();
            drag.current = { i, mode: e.clientX > r.right - 6 ? "size" : "move", x: e.clientX, y: e.clientY, n, key: `pr-${Date.now()}` };
            audition(n.p, n.v);
          }}
          onDoubleClick={(e) => { e.stopPropagation(); del(i); }}
          className="absolute cursor-move rounded-sm border border-black/50"
          style={{ left: n.s * px, top: (HI - n.p) * RH + 1, width: Math.max(4, n.l * px - 1), height: RH - 2, background: `hsl(190 90% ${35 + n.v * 30}%)` }}>
          <div className="absolute inset-y-0 right-0 w-1.5 cursor-ew-resize bg-white/30" />
        </div>
      ))}
      {local >= 0 && <div className="pointer-events-none absolute inset-y-0 w-px bg-cyan-300" style={{ left: local * px }} />}
    </div>
  );
}

function Velocity({ notes, px, width, setNotes, color }: { notes: Note[]; px: number; width: number; setNotes: (fn: (n: Note[]) => Note[], merge?: string) => void; color: string }) {
  const drag = useRef<{ i: number; key: string } | null>(null);
  const setFrom = (e: RPE<HTMLDivElement>, i: number) => {
    const r = (e.currentTarget.closest("[data-vel]") as HTMLElement).getBoundingClientRect();
    const v = Math.max(0.05, Math.min(1, 1 - (e.clientY - r.top) / VEL));
    setNotes((ns) => ns.map((n, j) => j === i ? { ...n, v: Math.round(v * 100) / 100 } : n), drag.current?.key);
  };
  return (
    <div data-vel className="sticky bottom-0 z-10 ml-14 border-t border-white/10 bg-[#101016]" style={{ width, height: VEL }} title="Velocity: drag a bar up or down">
      {notes.map((n, i) => (
        <div key={i} className="absolute bottom-0 w-2 cursor-ns-resize touch-none" style={{ left: n.s * px, height: VEL }}
          onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); drag.current = { i, key: `vel-${Date.now()}` }; setFrom(e, i); }}
          onPointerMove={(e) => { if (drag.current?.i === i) setFrom(e, i); }} onPointerUp={() => { drag.current = null; }}>
          <div className="absolute bottom-0 w-1.5 rounded-t" style={{ height: n.v * VEL, background: color }} />
        </div>
      ))}
    </div>
  );
}
