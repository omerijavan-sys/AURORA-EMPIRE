/**
 * The channel rack (left) and the playlist timeline (right), in one scroll area so every track's controls stay level with
 * its lane. Ruler with markers and loop region, clips you drag, trim and select, the playhead, and the live recording lane.
 */
import { memo, useEffect, useMemo, useRef, useState, type PointerEvent as RPE } from "react";
import { toast } from "sonner";
import { ChevronDown, ChevronUp, Copy, Flag, Minus, Plus, Repeat, Scissors, Trash2, ClipboardPaste, CopyPlus, Music2, Drum, X } from "lucide-react";
import { useBuffersVersion, useEd, usePlayhead } from "./context";
import { useStore, mapTrack } from "../store";
import { INSTRUMENT_NAMES, MARKER_LABELS, TRACK_COLORS, TRACK_DEFAULTS, emptySteps, type Clip, type Instrument, type Track, type TrackType } from "../types";
import { beatsPerBar, beatsToSec, clipEnd, contentLength, secToBeats, snap, songEnd } from "../theory";
import { addDrumClip, addMarker, addNotesClip, addTrack, deleteClip, deleteMarker, deleteTrack, duplicateClip, moveTrack, pasteClip, placeAt, setClip, splitAt } from "../actions";
import { IconBtn, Knob, field } from "./controls";

const ROW = 64, RULER = 36;
const HEAD = "w-[150px] sm:w-[200px]";
const SNAPS: [number, string][] = [[0, "Off"], [4, "Bar"], [1, "Beat"], [0.5, "1/8"], [0.25, "1/16"], [0.125, "1/32"]];

export default function Arrange() {
  const ed = useEd();
  const { store, engine, zoom, setZoom, sel } = ed;
  const tracks = useStore(store, (s) => s.doc.tracks);
  const clips = useStore(store, (s) => s.doc.clips);
  const markers = useStore(store, (s) => s.doc.markers);
  const loop = useStore(store, (s) => s.doc.loop);
  const grid = useStore(store, (s) => s.doc.snap);
  const ts = useStore(store, (s) => s.time_sig);
  const bar = beatsPerBar(ts);
  const total = Math.max(64 * bar, songEnd(clips, bar) + 16 * bar);
  const width = total * zoom;
  const scroller = useRef<HTMLDivElement>(null);
  const [addOpen, setAddOpen] = useState(false);
  const snapTo = (b: number) => snap(b, grid === 4 ? bar : grid);
  const clip = sel.clip ? clips.find((c) => c.id === sel.clip) ?? null : null;

  // follow the playhead while playing
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      const el = scroller.current;
      if (el && engine.transport.playing) {
        const x = engine.transport.position() * zoom, left = el.scrollLeft, w = el.clientWidth - 200;
        if (x > left + w - 40 || x < left) el.scrollLeft = Math.max(0, x - 80);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [engine, zoom]);

  const zoomBy = (f: number) => {
    const el = scroller.current; const pos = engine.transport.position();
    const z = Math.min(200, Math.max(4, Math.round(zoom * f)));
    setZoom(z);
    if (el) requestAnimationFrame(() => { el.scrollLeft = Math.max(0, pos * z - el.clientWidth / 2); });
  };

  const newClipFor = (t: Track, at: number) => {
    if (t.type === "vocal" && t.instrument === "none") { toast("Record into a vocal track, or put AI audio on it from AI Generate."); return; }
    const id = t.instrument === "kit"
      ? addDrumClip(store, t.id, at, store.state.doc.pattern?.steps ?? emptySteps())
      : t.instrument === "none" ? null : addNotesClip(store, t.id, at);
    if (!id) { toast("This track plays audio only. Choose an instrument for it to draw notes."); return; }
    ed.select(t.id, id); ed.setTab(t.instrument === "kit" ? "drums" : "piano");
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* tools for the timeline and the selected clip */}
      <div className="flex flex-wrap items-center gap-1 border-b border-white/10 bg-[#121218] px-2 py-1 text-[11px] text-zinc-400">
        <div className="relative">
          <button onClick={() => setAddOpen((o) => !o)} className="flex items-center gap-1 rounded-md bg-white/10 px-2 py-1 text-xs text-white hover:bg-white/15" aria-expanded={addOpen}><Plus className="h-3.5 w-3.5" />Track</button>
          {addOpen && (
            <div role="menu" aria-label="Add a track" className="absolute left-0 top-8 z-50 w-36 rounded-md border border-white/10 bg-[#1b1b24] p-1 shadow-xl" onMouseLeave={() => setAddOpen(false)}>
              {(Object.keys(TRACK_DEFAULTS) as TrackType[]).map((t) => (
                <button key={t} role="menuitem" onClick={() => { const id = addTrack(store, t); ed.select(id); setAddOpen(false); }} className="flex w-full items-center gap-2 rounded px-2 py-1 text-left text-xs text-zinc-200 hover:bg-white/10">
                  <span className="h-2.5 w-2.5 rounded-full" style={{ background: TRACK_DEFAULTS[t].color }} />{TRACK_DEFAULTS[t].name}</button>
              ))}
            </div>
          )}
        </div>
        <IconBtn label="Zoom out" onClick={() => zoomBy(0.8)}><Minus className="h-3.5 w-3.5" /></IconBtn>
        <IconBtn label="Zoom in" onClick={() => zoomBy(1.25)}><Plus className="h-3.5 w-3.5" /></IconBtn>
        <label className="flex items-center gap-1">Snap<select aria-label="Snap to grid" value={grid} onChange={(e) => store.doc((d) => ({ ...d, snap: Number(e.target.value) }))} className={field}>
          {SNAPS.map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select></label>
        <label className="flex items-center gap-1"><Flag className="h-3.5 w-3.5" /><select aria-label="Add a section marker at the playhead" value="" className={field}
          onChange={(e) => { if (e.target.value) addMarker(store, snapTo(engine.transport.position()), e.target.value as never); }}>
          <option value="">Marker…</option>{MARKER_LABELS.map((m) => <option key={m}>{m}</option>)}</select></label>
        {sel.track && !clip && (() => { const t = tracks.find((x) => x.id === sel.track); return t && t.instrument !== "none" ? (
          <button onClick={() => newClipFor(t, placeAt(store.state.doc, engine.transport.position()))} className="flex items-center gap-1 rounded-md px-2 py-1 text-xs text-zinc-200 hover:bg-white/10">
            {t.instrument === "kit" ? <Drum className="h-3.5 w-3.5" /> : <Music2 className="h-3.5 w-3.5" />}New pattern on {t.name}</button>) : null; })()}
        {ed.clipboard.current && !clip && sel.track && <IconBtn label="Paste at the playhead (Ctrl+V)" onClick={() => { const id = pasteClip(store, ed.clipboard.current!, placeAt(store.state.doc, engine.transport.position()), sel.track!); ed.select(sel.track, id); }}><ClipboardPaste className="h-3.5 w-3.5" />Paste</IconBtn>}
        {clip && <ClipTools clip={clip} />}
      </div>

      <div ref={scroller} className="relative min-h-0 flex-1 overflow-auto overscroll-contain bg-[#0b0b10]" onClick={(e) => { if (e.target === e.currentTarget) ed.select(sel.track, null); }}>
        <div className="relative" style={{ width: width + 200, minHeight: "100%" }}>
          {/* ruler row */}
          <div className="sticky top-0 z-30 flex" style={{ height: RULER }}>
            <div className={`sticky left-0 z-40 flex shrink-0 items-end border-b border-r border-white/10 bg-[#121218] px-2 pb-1 text-[10px] uppercase tracking-wider text-zinc-500 ${HEAD}`}>Channel rack</div>
            <Ruler width={width} total={total} bar={bar} zoom={zoom} markers={markers} loop={loop} snapTo={snapTo} />
          </div>
          {tracks.map((t, i) => (
            <div key={t.id} className="flex" style={{ height: ROW }}>
              <TrackHead track={t} index={i} count={tracks.length} />
              <Lane track={t} clips={clips} width={width} bar={bar} total={total} snapTo={snapTo} onNew={newClipFor} />
            </div>
          ))}
          {!tracks.length && <p className="p-6 text-sm text-zinc-500">No tracks yet. Add one with “+ Track”.</p>}
          <Playhead zoom={zoom} />
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- ruler
function Ruler({ width, total, bar, zoom, markers, loop, snapTo }: { width: number; total: number; bar: number; zoom: number; markers: { id: string; beat: number; label: string }[]; loop: { on: boolean; start: number; end: number }; snapTo: (b: number) => number }) {
  const { store, engine } = useEd();
  const drag = useRef<{ from: number } | null>(null);
  const beatOf = (e: RPE<HTMLDivElement>) => { const r = e.currentTarget.getBoundingClientRect(); return Math.max(0, (e.clientX - r.left) / zoom); };
  const labelEvery = zoom * bar < 40 ? (zoom * bar < 12 ? 8 : 4) : 1;
  const bars = Math.ceil(total / bar);
  return (
    <div className="relative shrink-0 cursor-pointer select-none border-b border-white/10 bg-[#15151d]" style={{ width }}>
      {/* loop strip (top): drag to set the loop region */}
      <div className="absolute inset-x-0 top-0 h-3" title="Drag here to set the loop region"
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); drag.current = { from: snapTo(beatOf(e)) }; }}
        onPointerMove={(e) => { if (!drag.current) return; const b = snapTo(beatOf(e)); const s = Math.min(b, drag.current.from), en = Math.max(b, drag.current.from);
          if (en - s >= 0.25) store.doc((d) => ({ ...d, loop: { on: true, start: s, end: en } }), "loop-drag"); }}
        onPointerUp={() => { drag.current = null; }} />
      <div className={`pointer-events-none absolute top-0 h-3 rounded-sm ${loop.on ? "bg-emerald-400/50" : "bg-zinc-500/30"}`} style={{ left: loop.start * zoom, width: (loop.end - loop.start) * zoom }} />
      {/* bar numbers: click to move the playhead */}
      <div className="absolute inset-x-0 bottom-0 top-3" onPointerDown={(e) => { engine.transport.seek(snapTo(beatOf(e))); }}>
        {Array.from({ length: bars }, (_, i) => i).filter((i) => i % labelEvery === 0).map((i) => (
          <div key={i} className="absolute bottom-0 h-full border-l border-white/15 pl-1 text-[10px] text-zinc-400" style={{ left: i * bar * zoom }}>{i + 1}</div>
        ))}
      </div>
      {markers.map((m) => (
        <div key={m.id} className="group absolute bottom-0 z-10 flex items-center gap-0.5 rounded-t bg-fuchsia-500/80 px-1 text-[9px] font-semibold text-black" style={{ left: m.beat * zoom }}>
          <button onClick={() => engine.transport.seek(m.beat)} title={`Go to ${m.label}`}>{m.label}</button>
          <button onClick={() => deleteMarker(store, m.id)} aria-label={`Delete marker ${m.label}`} className="hidden group-hover:block"><X className="h-2.5 w-2.5" /></button>
        </div>
      ))}
    </div>
  );
}

function Playhead({ zoom }: { zoom: number }) {
  const { engine } = useEd();
  const b = usePlayhead(engine);
  return <div className="pointer-events-none absolute bottom-0 top-0 z-[5] w-px bg-cyan-300 shadow-[0_0_6px_rgba(34,211,238,0.9)]" style={{ left: headPx() + b * zoom }} />;
}
/** The rack's width at this screen size (matches HEAD). */
const headPx = () => (window.matchMedia?.("(min-width: 640px)").matches ? 200 : 150);

// ---------------------------------------------------------------- one track's controls
const TrackHead = memo(function TrackHead({ track: t, index, count }: { track: Track; index: number; count: number }) {
  const ed = useEd();
  const { store, sel } = ed;
  const [renaming, setRenaming] = useState(false);
  const set = (patch: Partial<Track>, merge?: string) => store.doc((d) => mapTrack(d, t.id, (x) => ({ ...x, ...patch })), merge);
  const active = sel.track === t.id;
  return (
    <div onClick={() => ed.select(t.id, sel.clip && store.state.doc.clips.find((c) => c.id === sel.clip)?.track === t.id ? sel.clip : null)}
      className={`sticky left-0 z-10 flex shrink-0 gap-1.5 overflow-hidden border-b border-r border-white/10 px-1.5 py-1 ${HEAD} ${active ? "bg-[#1d1d29]" : "bg-[#14141b]"}`}>
      <button aria-label={`Color of ${t.name}`} title="Change color" onClick={(e) => { e.stopPropagation(); set({ color: TRACK_COLORS[(TRACK_COLORS.indexOf(t.color) + 1) % TRACK_COLORS.length] }); }}
        className="w-1.5 shrink-0 rounded-full" style={{ background: t.color }} />
      <div className="flex min-w-0 flex-1 flex-col justify-between">
        <div className="flex items-center gap-1">
          {renaming ? <input autoFocus defaultValue={t.name} maxLength={40} aria-label="Track name" className={`${field} w-full py-0`}
              onBlur={(e) => { const n = e.target.value.trim(); if (n) set({ name: n }); setRenaming(false); }} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); if (e.key === "Escape") setRenaming(false); }} />
            : <button onDoubleClick={() => setRenaming(true)} title="Double-click to rename" className="min-w-0 flex-1 truncate text-left text-xs font-semibold text-zinc-100">{t.name}</button>}
          <button aria-pressed={t.mute} title="Mute" onClick={(e) => { e.stopPropagation(); set({ mute: !t.mute }); }} className={`h-5 w-5 rounded text-[10px] font-bold ${t.mute ? "bg-amber-400 text-black" : "bg-white/10 text-zinc-300"}`}>M</button>
          <button aria-pressed={t.solo} title="Solo" onClick={(e) => { e.stopPropagation(); set({ solo: !t.solo }); }} className={`h-5 w-5 rounded text-[10px] font-bold ${t.solo ? "bg-cyan-400 text-black" : "bg-white/10 text-zinc-300"}`}>S</button>
          <button aria-pressed={t.arm} title="Arm for recording" onClick={(e) => { e.stopPropagation(); store.doc((d) => ({ ...d, tracks: d.tracks.map((x) => ({ ...x, arm: x.id === t.id ? !t.arm : false })) })); }}
            className={`flex h-5 w-5 items-center justify-center rounded ${t.arm ? "bg-rose-500" : "bg-white/10"}`}><span className={`h-2 w-2 rounded-full ${t.arm ? "bg-white" : "bg-rose-400"}`} /></button>
        </div>
        <div className="flex items-center gap-1">
          <select aria-label={`Instrument of ${t.name}`} value={t.instrument} onClick={(e) => e.stopPropagation()} onChange={(e) => set({ instrument: e.target.value as Instrument })} className={`${field} w-[64px] min-w-0 px-1 py-0 text-[10px]`}>
            {(Object.keys(INSTRUMENT_NAMES) as Instrument[]).map((k) => <option key={k} value={k}>{INSTRUMENT_NAMES[k]}</option>)}</select>
          <input type="range" aria-label={`Volume of ${t.name}`} min={0} max={1.5} step={0.01} value={t.volume} onChange={(e) => set({ volume: Number(e.target.value) }, `vol-${t.id}`)} className="hidden w-9 accent-cyan-400 sm:block" />
          <div className="hidden sm:block"><Knob label="" size={18} value={t.pan} min={-1} max={1} reset={0} onChange={(v) => set({ pan: v }, `pan-${t.id}`)} format={(v) => v === 0 ? "Center" : `${Math.round(Math.abs(v) * 100)}% ${v < 0 ? "left" : "right"}`} /></div>
          <div className="ml-auto flex shrink-0">
            <button aria-label="Move track up" disabled={index === 0} onClick={(e) => { e.stopPropagation(); moveTrack(store, t.id, -1); }} className="text-zinc-500 hover:text-white disabled:opacity-20"><ChevronUp className="h-3.5 w-3.5" /></button>
            <button aria-label="Move track down" disabled={index === count - 1} onClick={(e) => { e.stopPropagation(); moveTrack(store, t.id, 1); }} className="text-zinc-500 hover:text-white disabled:opacity-20"><ChevronDown className="h-3.5 w-3.5" /></button>
            <button aria-label={`Delete ${t.name}`} onClick={(e) => { e.stopPropagation(); const n = store.state.doc.clips.filter((c) => c.track === t.id).length;
              if (!n || window.confirm(`Delete “${t.name}” and its ${n} clip${n > 1 ? "s" : ""}? You can undo this.`)) { deleteTrack(store, t.id); ed.select(null); } }}
              className="text-zinc-500 hover:text-rose-300"><Trash2 className="h-3.5 w-3.5" /></button>
          </div>
        </div>
      </div>
    </div>
  );
});

// ---------------------------------------------------------------- one track's lane
function Lane({ track, clips, width, bar, total, snapTo, onNew }: { track: Track; clips: Clip[]; width: number; bar: number; total: number; snapTo: (b: number) => number; onNew: (t: Track, at: number) => void }) {
  const ed = useEd();
  const { zoom, sel, rec } = ed;
  const mine = clips.filter((c) => c.track === track.id);
  const bg = useMemo(() => `repeating-linear-gradient(90deg, rgba(255,255,255,0.07) 0 1px, transparent 1px ${bar * zoom}px), repeating-linear-gradient(90deg, rgba(255,255,255,0.025) 0 1px, transparent 1px ${zoom}px)`, [bar, zoom]);
  return (
    <div className={`relative shrink-0 border-b border-white/5 ${sel.track === track.id ? "bg-white/[0.025]" : ""}`} style={{ width, backgroundImage: zoom >= 8 ? bg : undefined }}
      onPointerDown={(e) => { if (e.target === e.currentTarget) ed.select(track.id, null); }}
      onDoubleClick={(e) => { if (e.target !== e.currentTarget) return; const r = e.currentTarget.getBoundingClientRect(); onNew(track, snapTo((e.clientX - r.left) / zoom)); }}>
      {mine.map((c) => <ClipView key={c.id} clip={c} track={track} snapTo={snapTo} total={total} />)}
      {rec?.track === track.id && <RecLane start={rec.start} />}
    </div>
  );
}

function RecLane({ start }: { start: number }) {
  const { engine, zoom, recPeaks } = useEd();
  const pos = usePlayhead(engine);
  const w = Math.max(2, (pos - start) * zoom);
  const pts = recPeaks.current;
  const n = Math.min(pts.length, 600);
  const path = n ? Array.from({ length: n }, (_, i) => { const v = pts[Math.floor((i / n) * pts.length)]; return `M${i} ${50 - v * 48}V${50 + v * 48}`; }).join("") : "";
  return (
    <div className="pointer-events-none absolute inset-y-1 rounded border border-rose-400/70 bg-rose-500/20" style={{ left: start * zoom, width: w }}>
      <span className="absolute left-1 top-0.5 text-[9px] font-bold text-rose-100">● REC</span>
      <svg className="h-full w-full" viewBox={`0 0 ${Math.max(1, n)} 100`} preserveAspectRatio="none"><path d={path} stroke="#fda4af" strokeWidth={1} vectorEffect="non-scaling-stroke" /></svg>
    </div>
  );
}

// ---------------------------------------------------------------- a clip
type DragMode = "move" | "trimL" | "trimR";
function ClipView({ clip: c, track, snapTo, total }: { clip: Clip; track: Track; snapTo: (b: number) => number; total: number }) {
  const ed = useEd();
  const { store, zoom, sel, engine } = ed;
  const drag = useRef<{ mode: DragMode; x: number; y: number; c: Clip; key: string; moved: boolean } | null>(null);
  const selected = sel.clip === c.id;
  const bpm = store.state.bpm;
  const minLen = 0.25;

  const onDown = (e: RPE<HTMLDivElement>, mode: DragMode) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { mode, x: e.clientX, y: e.clientY, c, key: `drag-${c.id}-${Date.now()}`, moved: false };
    ed.select(track.id, c.id);
  };
  const onMove = (e: RPE<HTMLDivElement>) => {
    const d = drag.current; if (!d) return;
    const dx = (e.clientX - d.x) / zoom;
    if (!d.moved && Math.abs(e.clientX - d.x) < 3 && Math.abs(e.clientY - d.y) < 6) return;
    d.moved = true;
    const o = d.c, end = clipEnd(o);
    if (d.mode === "move") {
      const start = Math.min(total, snapTo(o.start + dx));
      const tracks = store.state.doc.tracks;
      const rows = Math.round((e.clientY - d.y) / ROW);
      const ti = Math.min(tracks.length - 1, Math.max(0, tracks.findIndex((t) => t.id === o.track) + rows));
      setClip(store, o.id, { start, track: tracks[ti].id }, d.key);
      if (tracks[ti].id !== sel.track) ed.select(tracks[ti].id, o.id);
    } else if (d.mode === "trimL") {
      // how far left the clip can grow: back to the start of its audio or pattern
      const room = o.kind === "audio" && o.audio ? secToBeats(o.audio.offset, bpm) : o.offset;
      let start = snapTo(o.start + dx);
      start = Math.max(o.start - room, Math.min(end - minLen, start, end - minLen));
      start = Math.max(0, start);
      const delta = start - o.start;
      const patch: Partial<Clip> = { start, length: end - start };
      if (o.kind === "audio" && o.audio) patch.audio = { ...o.audio, offset: Math.max(0, o.audio.offset + beatsToSec(delta, bpm)) };
      else patch.offset = Math.max(0, o.offset + delta);
      setClip(store, o.id, patch, d.key);
    } else {
      let e2 = Math.max(o.start + minLen, snapTo(end + dx));
      if (o.kind === "audio" && o.audio && !o.loop) e2 = Math.min(e2, o.start + secToBeats(o.audio.duration - o.audio.offset, bpm));
      if (o.kind === "notes" && !o.loop) e2 = Math.min(e2, o.start + contentLength(o) - o.offset);
      setClip(store, o.id, { length: Math.max(minLen, e2 - o.start) }, d.key);
    }
  };
  const onUp = () => { drag.current = null; };
  useBuffersVersion(engine);
  const st = engine.buffers.state(c.audio?.ref ?? "");

  return (
    <div role="button" tabIndex={0} aria-label={`${c.name} clip on ${track.name}`} aria-pressed={selected}
      onPointerDown={(e) => onDown(e, "move")} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
      onDoubleClick={(e) => { e.stopPropagation(); if (c.kind !== "audio") ed.setTab(c.kind === "drums" ? "drums" : "piano"); }}
      className={`absolute inset-y-1 cursor-grab touch-none overflow-hidden rounded-md border text-[10px] active:cursor-grabbing ${selected ? "border-white ring-1 ring-white/70" : "border-black/40"}`}
      style={{ left: c.start * zoom, width: Math.max(4, c.length * zoom), background: `${track.color}33`, borderLeftColor: track.color }}>
      <div className="pointer-events-none absolute inset-x-0 top-0 flex items-center gap-1 truncate px-1 font-semibold" style={{ background: `${track.color}aa`, color: "#09090b" }}>
        {c.loop && <Repeat className="h-2.5 w-2.5 shrink-0" />}<span className="truncate">{c.name}</span>
      </div>
      <div className="pointer-events-none absolute inset-x-0 bottom-0 top-3.5">
        {c.kind === "audio" ? (st === "ready" ? <Wave clip={c} /> : <p className="p-1 text-zinc-400">{st === "loading" ? "Loading audio…" : "Audio missing"}</p>)
          : c.kind === "notes" ? <MiniNotes clip={c} color={track.color} /> : <MiniSteps clip={c} color={track.color} />}
      </div>
      {/* fades */}
      {c.fadeIn > 0 && <svg className="pointer-events-none absolute left-0 top-0 h-full" style={{ width: c.fadeIn * zoom }} viewBox="0 0 10 10" preserveAspectRatio="none"><path d="M0 10 L10 0 L0 0Z" fill="rgba(0,0,0,0.45)" /></svg>}
      {c.fadeOut > 0 && <svg className="pointer-events-none absolute right-0 top-0 h-full" style={{ width: c.fadeOut * zoom }} viewBox="0 0 10 10" preserveAspectRatio="none"><path d="M0 0 L10 10 L10 0Z" fill="rgba(0,0,0,0.45)" /></svg>}
      <div onPointerDown={(e) => onDown(e, "trimL")} className="absolute inset-y-0 left-0 w-1.5 cursor-ew-resize hover:bg-white/40" title="Drag to trim the start" />
      <div onPointerDown={(e) => onDown(e, "trimR")} className="absolute inset-y-0 right-0 w-1.5 cursor-ew-resize hover:bg-white/40" title="Drag to trim the end" />
    </div>
  );
}

function Wave({ clip: c }: { clip: Clip }) {
  const { engine, store } = useEd();
  useBuffersVersion(engine);
  const peaks = engine.buffers.peaks(c.audio!.ref);
  const bpm = store.state.bpm;
  const path = useMemo(() => {
    if (!peaks || !c.audio) return "";
    const a = c.audio, secs = beatsToSec(c.length, bpm), N = 400, loopLen = Math.max(0.01, a.duration - a.offset);
    let d = "";
    for (let i = 0; i < N; i++) {
      let t = (i / N) * secs;
      if (c.loop) t %= loopLen;
      const at = a.offset + t;
      if (at >= a.duration) break;
      const v = peaks[Math.min(peaks.length - 1, Math.floor((at * 1000) / 60))] ?? 0;
      d += `M${i} ${50 - v * 48}V${50 + v * 48}`;
    }
    return d;
  }, [peaks, c.audio, c.length, c.loop, bpm]);
  return <svg className="h-full w-full" viewBox="0 0 400 100" preserveAspectRatio="none"><path d={path} stroke="rgba(255,255,255,0.75)" strokeWidth={1} vectorEffect="non-scaling-stroke" /></svg>;
}

function MiniNotes({ clip: c, color }: { clip: Clip; color: string }) {
  const notes = c.notes ?? [];
  if (!notes.length) return <p className="px-1 text-zinc-500">Empty: double-click to draw notes</p>;
  const lo = Math.min(...notes.map((n) => n.p)), hi = Math.max(...notes.map((n) => n.p)), span = Math.max(12, hi - lo + 1);
  const len = contentLength(c), reps = c.loop ? Math.ceil((c.length + c.offset) / len) : 1;
  return (
    <svg className="h-full w-full" viewBox={`0 0 ${c.length} ${span}`} preserveAspectRatio="none">
      {Array.from({ length: reps }, (_, r) => notes.map((n, i) => {
        const x = r * len + n.s - c.offset;
        return x + n.l > 0 && x < c.length ? <rect key={`${r}-${i}`} x={x} y={hi - n.p} width={Math.min(n.l, c.length - x)} height={0.8} fill={color} /> : null;
      }))}
    </svg>
  );
}
function MiniSteps({ clip: c, color }: { clip: Clip; color: string }) {
  const steps = c.steps ?? [];
  const n = steps[0]?.length ?? 16, spb = c.stepsPerBeat ?? 4, cells: JSX.Element[] = [];
  const count = Math.ceil(c.length * spb);
  for (let k = 0; k < count && cells.length < 4000; k++) {
    const s = (Math.floor(c.offset * spb) + k) % n;
    steps.forEach((row, p) => { if (row[s] > 0) cells.push(<rect key={`${k}-${p}`} x={k / spb} y={p} width={0.8 / spb} height={0.8} fill={color} opacity={0.4 + row[s] * 0.6} />); });
  }
  return <svg className="h-full w-full" viewBox={`0 0 ${c.length} 16`} preserveAspectRatio="none">{cells}</svg>;
}

// ---------------------------------------------------------------- selected clip
function ClipTools({ clip: c }: { clip: Clip }) {
  const ed = useEd();
  const { store, engine } = ed;
  return (
    <div className="flex flex-wrap items-center gap-1 border-l border-white/10 pl-2">
      <input aria-label="Clip name" defaultValue={c.name} key={c.id} maxLength={60} onBlur={(e) => { const n = e.target.value.trim(); if (n && n !== c.name) setClip(store, c.id, { name: n }); }} className={`${field} w-24 py-0.5`} />
      <IconBtn label="Split at the playhead (Ctrl+E)" onClick={() => { if (!splitAt(store, c.id, engine.transport.position())) toast("Move the playhead inside the clip to split it."); }}><Scissors className="h-3.5 w-3.5" /></IconBtn>
      <IconBtn label="Copy (Ctrl+C)" onClick={() => { ed.clipboard.current = c; toast("Clip copied. Paste it with Ctrl+V or the Paste button."); }}><Copy className="h-3.5 w-3.5" /></IconBtn>
      <IconBtn label="Paste at the playhead (Ctrl+V)" disabled={!ed.clipboard.current} onClick={() => { const id = pasteClip(store, ed.clipboard.current!, placeAt(store.state.doc, engine.transport.position()), c.track); ed.select(c.track, id); }}><ClipboardPaste className="h-3.5 w-3.5" /></IconBtn>
      <IconBtn label="Duplicate (Ctrl+D)" onClick={() => { const id = duplicateClip(store, c.id); if (id) ed.select(c.track, id); }}><CopyPlus className="h-3.5 w-3.5" /></IconBtn>
      <IconBtn label="Loop the clip" active={c.loop} onClick={() => setClip(store, c.id, { loop: !c.loop })}><Repeat className="h-3.5 w-3.5" /></IconBtn>
      <label className="flex items-center gap-0.5" title="Fade in (beats)">In<input type="number" min={0} max={64} step={0.25} value={c.fadeIn} onChange={(e) => setClip(store, c.id, { fadeIn: Math.min(c.length, Math.max(0, Number(e.target.value) || 0)) }, `fi-${c.id}`)} className={`${field} w-12 py-0`} /></label>
      <label className="flex items-center gap-0.5" title="Fade out (beats)">Out<input type="number" min={0} max={64} step={0.25} value={c.fadeOut} onChange={(e) => setClip(store, c.id, { fadeOut: Math.min(c.length, Math.max(0, Number(e.target.value) || 0)) }, `fo-${c.id}`)} className={`${field} w-12 py-0`} /></label>
      <label className="flex items-center gap-0.5" title="Clip level">Gain<input type="range" min={0} max={2} step={0.01} value={c.gain} onChange={(e) => setClip(store, c.id, { gain: Number(e.target.value) }, `g-${c.id}`)} className="w-14 accent-cyan-400" /></label>
      <IconBtn label="Delete clip (Delete)" danger onClick={() => { deleteClip(store, c.id); ed.select(c.track, null); }}><Trash2 className="h-3.5 w-3.5" /></IconBtn>
    </div>
  );
}
