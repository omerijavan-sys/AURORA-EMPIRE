import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeftRight, Eye, EyeOff, Lock, LockOpen, Magnet, Minus, Plus, Trash2, Volume2, VolumeX, Headphones } from "lucide-react";
import type { Player } from "./player";
import { useEditor, type Editor } from "./store";
import type { MediaStore } from "./media";
import { transitionOf } from "./anim";
import type { ClipItem, Item, Track, TrackKind } from "./types";
import { end, fits, projectDuration } from "./types";

const TRACK_H: Record<TrackKind, number> = { video: 56, overlay: 44, text: 30, sticker: 30, audio: 40, voice: 40, effect: 26 };
const TONE: Record<TrackKind, string> = {
  video: "from-violet-500/70 to-fuchsia-500/60", overlay: "from-sky-500/70 to-indigo-500/60", text: "from-amber-400/80 to-orange-500/70",
  sticker: "from-pink-400/80 to-rose-500/70", audio: "from-emerald-500/70 to-teal-500/60", voice: "from-cyan-500/70 to-sky-500/60", effect: "from-yellow-300/70 to-lime-400/60",
};

type Drag = { kind: "move" | "start" | "end"; id: string; x0: number; start: number; dur: number; in: number; track: string; moved: boolean } | null;

/** The multi-track timeline: ruler, playhead, tracks with their controls, clips to drag, trim and select. */
export default function Timeline({ editor, player, media, onTransition, compact }: { editor: Editor; player: Player; media: MediaStore; onTransition: (clipId: string) => void; compact: boolean }) {
  const project = useEditor(editor, (s) => s.project);
  const selected = useEditor(editor, (s) => s.selected);
  const zoom = useEditor(editor, (s) => s.zoom);
  const snapOn = useEditor(editor, (s) => s.snap);
  const scroller = useRef<HTMLDivElement>(null);
  const [now, setNow] = useState(player.now);
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  useEffect(() => player.onTick(setNow), [player]);
  const dur = projectDuration(project);
  const width = Math.max(600, (dur + 15) * zoom);
  const head = compact ? 64 : 132;

  // thumbnails of the files on the timeline
  useEffect(() => {
    let live = true;
    for (const m of media.all()) if (m.thumb && !thumbs[m.id]) void media.thumbUrl(m.id).then((u) => { if (live && u) setThumbs((t) => ({ ...t, [m.id]: u })); });
    return () => { live = false; };
  }, [project, media]); // eslint-disable-line react-hooks/exhaustive-deps

  // keep the playhead in view while playing
  useEffect(() => {
    const el = scroller.current; if (!el || !editor.s.playing) return;
    const x = now * zoom;
    if (x < el.scrollLeft || x > el.scrollLeft + el.clientWidth - head - 40) el.scrollLeft = Math.max(0, x - 60);
  }, [now, zoom, editor, head]);

  // snapping: item edges, the playhead and markers, within 8 px
  const edges = useMemo(() => {
    const e: number[] = [0];
    for (const t of project.tracks) for (const i of t.items) e.push(i.start, end(i));
    for (const m of project.markers) e.push(m.t);
    return e;
  }, [project]);
  const snap = (t: number, skip?: string) => {
    if (!snapOn) return t;
    const own = skip ? editor.find(skip)?.item : undefined;
    let best = t, bestD = 8 / zoom;
    for (const e of [...edges, now]) { if (own && (e === own.start || e === end(own))) continue; const d = Math.abs(e - t); if (d < bestD) { bestD = d; best = e; } }
    return best;
  };

  const drag = useRef<Drag>(null);
  const maxLen = (it: Item): number => {
    if (it.type !== "clip") return Infinity;
    const m = media.info(it.mediaId);
    if (!m || m.kind === "image" || it.loop || it.freeze || !m.duration) return Infinity;
    return it.reverse ? (it.in + it.dur * it.speed) / it.speed : (m.duration - it.in) / it.speed;
  };
  const startDrag = (e: React.PointerEvent, it: Item, track: Track, kind: "move" | "start" | "end") => {
    e.stopPropagation();
    if (!selected.includes(it.id)) editor.select(e.shiftKey ? [...selected, it.id] : [it.id]);
    if (track.locked) return;
    drag.current = { kind, id: it.id, x0: e.clientX, start: it.start, dur: it.dur, in: it.type === "clip" ? it.in : 0, track: track.id, moved: false };
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
  };
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current; if (!d) return;
    const dx = (e.clientX - d.x0) / zoom;
    if (!d.moved && Math.abs(e.clientX - d.x0) < 3) return;
    if (!d.moved) { d.moved = true; editor.begin(); }
    const overTrack = (document.elementsFromPoint(e.clientX, e.clientY).find((el) => (el as HTMLElement).dataset?.track) as HTMLElement | undefined)?.dataset.track;
    editor.live((p) => {
      const r = editor.find(d.id, p); if (!r) return;
      const it = r.item;
      if (d.kind === "move") {
        let s = Math.max(0, d.start + dx);
        const sEnd = snap(s + d.dur, d.id); const sStart = snap(s, d.id);
        s = sStart !== s ? sStart : sEnd !== s + d.dur ? sEnd - d.dur : s;
        editor.moveTo(p, d.id, s, overTrack);
      } else if (d.kind === "start") {
        const room = it.type === "clip" && !it.loop && !it.freeze && media.info(it.mediaId)?.kind !== "image" ? (it.reverse ? Infinity : d.in / Math.max(0.01, it.speed)) : Infinity;
        let s = snap(Math.max(0, d.start + dx), d.id);
        s = Math.max(s, d.start - room);
        s = Math.min(s, d.start + d.dur - 0.1);
        const delta = s - d.start;
        it.start = s; it.dur = d.dur - delta;
        if (it.type === "clip" && !it.reverse && !it.freeze) it.in = Math.max(0, d.in + delta * it.speed);
      } else {
        let e2 = snap(d.start + d.dur + dx, d.id);
        e2 = Math.max(d.start + 0.1, Math.min(e2, d.start + maxLen({ ...it, dur: d.dur, in: d.in } as Item)));
        it.dur = e2 - it.start;
        if (it.type === "clip" && it.reverse) it.in = Math.max(0, d.in + (d.dur - it.dur) * it.speed);
      }
    });
  };
  const onUp = () => { if (drag.current?.moved) editor.commit(); drag.current = null; };

  // seeking on the ruler; zoom with ctrl + wheel or two fingers
  const seekAt = (clientX: number) => { const el = scroller.current!; const r = el.getBoundingClientRect(); player.pause(); player.seek(snap((clientX - r.left - head + el.scrollLeft) / zoom)); };
  const pointers = useRef(new Map<number, number>()); const pinch = useRef<{ d: number; z: number } | null>(null);
  const setZoom = (z: number) => editor.set({ zoom: Math.max(4, Math.min(400, z)) });
  useEffect(() => {
    const el = scroller.current; if (!el) return;
    const wheel = (e: WheelEvent) => { if (e.ctrlKey || e.metaKey) { e.preventDefault(); setZoom(editor.s.zoom * (e.deltaY < 0 ? 1.15 : 0.87)); } };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, [editor]); // eslint-disable-line react-hooks/exhaustive-deps
  const touchDown = (e: React.PointerEvent) => { if (e.pointerType !== "touch") return; pointers.current.set(e.pointerId, e.clientX); if (pointers.current.size === 2) { const [a, b] = [...pointers.current.values()]; pinch.current = { d: Math.abs(a - b), z: zoom }; } };
  const touchMove = (e: React.PointerEvent) => { if (!pointers.current.has(e.pointerId)) return; pointers.current.set(e.pointerId, e.clientX); if (pinch.current && pointers.current.size === 2) { const [a, b] = [...pointers.current.values()]; setZoom(pinch.current.z * (Math.abs(a - b) / Math.max(10, pinch.current.d))); } };
  const touchUp = (e: React.PointerEvent) => { pointers.current.delete(e.pointerId); if (pointers.current.size < 2) pinch.current = null; };

  const ticks = useMemo(() => {
    const step = zoom > 120 ? 0.5 : zoom > 50 ? 1 : zoom > 20 ? 5 : zoom > 8 ? 10 : 30;
    const out: number[] = []; for (let t = 0; t <= width / zoom; t += step) out.push(t); return out;
  }, [zoom, width]);

  return (
    <div className="flex h-full min-h-0 flex-col border-t border-white/10 bg-[#0b0a1f] text-white">
      <div className="flex items-center gap-2 border-b border-white/5 px-2 py-1">
        <button onClick={() => setZoom(zoom / 1.3)} aria-label="Zoom out" className="rounded p-1 hover:bg-white/10"><Minus className="h-3.5 w-3.5" /></button>
        <input type="range" min={4} max={400} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} aria-label="Timeline zoom" className="h-1 w-24 accent-fuchsia-400" />
        <button onClick={() => setZoom(zoom * 1.3)} aria-label="Zoom in" className="rounded p-1 hover:bg-white/10"><Plus className="h-3.5 w-3.5" /></button>
        <button onClick={() => editor.set({ snap: !snapOn })} aria-pressed={snapOn} title="Snap to edges and the playhead" className={`ml-1 flex items-center gap-1 rounded px-1.5 py-1 text-[10px] ${snapOn ? "bg-fuchsia-500/25 text-fuchsia-100" : "text-white/50"}`}><Magnet className="h-3 w-3" />Snap</button>
        <div className="ml-auto flex gap-1">
          {(["overlay", "text", "audio", "voice"] as TrackKind[]).map((k) => <button key={k} onClick={() => editor.addTrack(k)} className="rounded bg-white/5 px-1.5 py-0.5 text-[10px] text-white/70 hover:bg-white/10">+ {k === "voice" ? "Voice" : k[0].toUpperCase() + k.slice(1)}</button>)}
        </div>
      </div>
      <div ref={scroller} className="relative min-h-0 flex-1 overflow-auto overscroll-contain" onPointerDown={touchDown} onPointerMove={(e) => { touchMove(e); onMove(e); }} onPointerUp={(e) => { touchUp(e); onUp(); }} onPointerCancel={(e) => { touchUp(e); onUp(); }}>
        <div className="relative" style={{ width: width + head }}>
          {/* ruler */}
          <div className="sticky top-0 z-20 flex h-6 bg-[#0b0a1f]">
            <div className="sticky left-0 z-30 shrink-0 bg-[#0b0a1f]" style={{ width: head }} />
            <div className="relative flex-1 cursor-pointer" onPointerDown={(e) => { if (e.pointerType === "touch" && pointers.current.size > 1) return; seekAt(e.clientX); const mv = (ev: PointerEvent) => seekAt(ev.clientX); const stop = () => { window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", stop); }; window.addEventListener("pointermove", mv); window.addEventListener("pointerup", stop); }}>
              {ticks.map((t) => <span key={t} className="absolute top-0 h-full border-l border-white/15 pl-1 text-[9px] text-white/45" style={{ left: t * zoom }}>{t % 1 === 0 ? `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}` : ""}</span>)}
              {project.markers.map((m) => <button key={m.id} title={m.label || "Marker"} onClick={(e) => { e.stopPropagation(); player.seek(m.t); }} onDoubleClick={() => editor.edit((p) => { p.markers = p.markers.filter((x) => x.id !== m.id); })}
                className="absolute top-0 h-3 w-3 -translate-x-1/2 rotate-45 rounded-sm" style={{ left: m.t * zoom, background: m.color }} />)}
            </div>
          </div>
          {/* tracks */}
          {project.tracks.map((track) => (
            <div key={track.id} className="flex border-b border-white/5" style={{ height: TRACK_H[track.kind] }}>
              <div className="sticky left-0 z-10 flex shrink-0 items-center gap-0.5 border-r border-white/10 bg-[#0f0d26] px-1" style={{ width: head }}>
                {!compact && <span className="mr-auto truncate text-[10px] text-white/60">{track.name}</span>}
                <button onClick={() => editor.trackFlag(track.id, "locked")} title={track.locked ? "Unlock" : "Lock"} className="rounded p-0.5 text-white/50 hover:bg-white/10">{track.locked ? <Lock className="h-3 w-3 text-amber-300" /> : <LockOpen className="h-3 w-3" />}</button>
                {track.kind !== "audio" && track.kind !== "voice" && <button onClick={() => editor.trackFlag(track.id, "hidden")} title={track.hidden ? "Show" : "Hide"} className="rounded p-0.5 text-white/50 hover:bg-white/10">{track.hidden ? <EyeOff className="h-3 w-3 text-amber-300" /> : <Eye className="h-3 w-3" />}</button>}
                {(track.kind === "video" || track.kind === "overlay" || track.kind === "audio" || track.kind === "voice") && <>
                  <button onClick={() => editor.trackFlag(track.id, "muted")} title={track.muted ? "Unmute" : "Mute"} className="rounded p-0.5 text-white/50 hover:bg-white/10">{track.muted ? <VolumeX className="h-3 w-3 text-amber-300" /> : <Volume2 className="h-3 w-3" />}</button>
                  {!compact && <button onClick={() => editor.trackFlag(track.id, "solo")} title="Solo" className={`rounded p-0.5 hover:bg-white/10 ${track.solo ? "text-cyan-300" : "text-white/50"}`}><Headphones className="h-3 w-3" /></button>}
                </>}
                {!compact && project.tracks.filter((t) => t.kind === track.kind).length > 1 && <button onClick={() => { if (!track.items.length || confirm(`Delete the ${track.name} track and its ${track.items.length} items?`)) editor.removeTrack(track.id); }} title="Delete track" className="rounded p-0.5 text-white/40 hover:bg-white/10"><Trash2 className="h-3 w-3" /></button>}
              </div>
              <div data-track={track.id} className={`relative flex-1 ${track.hidden ? "opacity-40" : ""}`}
                onPointerDown={(e) => { if (e.target === e.currentTarget) { editor.select([]); if (e.pointerType !== "touch") seekAt(e.clientX); } }}
                onDragOver={(e) => { if (e.dataTransfer.types.includes("aurora/media")) e.preventDefault(); }}
                onDrop={(e) => {
                  const id = e.dataTransfer.getData("aurora/media"); const m = id ? media.info(id) : undefined; if (!m) return;
                  const el = scroller.current!; const r = el.getBoundingClientRect();
                  const at = snap(Math.max(0, (e.clientX - r.left - head + el.scrollLeft) / zoom));
                  const probe = { type: "clip", mediaId: m.id } as unknown as Item;
                  editor.addMedia(m, { at, kind: fits(track.kind, probe, m) ? track.kind : undefined, track: track.id });
                }}>
                {track.items.map((it) => {
                  const sel = selected.includes(it.id);
                  const clip = it.type === "clip" ? it : null;
                  const m = clip ? media.info(clip.mediaId) : undefined;
                  const label = it.type === "text" ? it.text : it.type === "sticker" ? (it.emoji ?? "Sticker") : it.type === "effect" ? it.fx.id : clip?.name ?? m?.name ?? "Clip";
                  const tr = clip && (track.kind === "video" || track.kind === "overlay") ? transitionOf(track, clip) : null;
                  const hasPrev = clip && track.items.some((x) => x.id !== clip.id && Math.abs(end(x) - clip.start) < 0.05);
                  return (
                    <div key={it.id} className={`absolute top-0.5 bottom-0.5 overflow-hidden rounded-md bg-gradient-to-r ${TONE[track.kind]} ${sel ? "ring-2 ring-white" : "ring-1 ring-black/30"} ${track.locked ? "cursor-not-allowed" : "cursor-grab"} touch-none`}
                      style={{ left: it.start * zoom, width: Math.max(4, it.dur * zoom) }}
                      onPointerDown={(e) => startDrag(e, it, track, "move")} onDoubleClick={() => player.seek(it.start)}>
                      {clip && m?.kind !== "audio" && thumbs[clip.mediaId] && <div className="absolute inset-0 opacity-50" style={{ backgroundImage: `url(${thumbs[clip.mediaId]})`, backgroundSize: "auto 100%", backgroundRepeat: "repeat-x" }} />}
                      {clip && m?.peaks?.length && (track.kind === "audio" || track.kind === "voice" || track.kind === "video") ? <Wave peaks={m.peaks} clip={clip} mediaDur={m.duration ?? clip.dur} /> : null}
                      <span className="relative block truncate px-1.5 pt-0.5 text-[10px] font-semibold text-white drop-shadow">{clip && clip.speed !== 1 ? `${clip.speed}× ` : ""}{clip?.reverse ? "⟲ " : ""}{clip?.freeze ? "❄ " : ""}{label}</span>
                      {Object.values(it.keys ?? {}).flat().map((k, n) => <span key={n} className="absolute bottom-0.5 h-1.5 w-1.5 -translate-x-1/2 rotate-45 bg-amber-300" style={{ left: (k?.t ?? 0) * zoom }} />)}
                      {!track.locked && <>
                        <span onPointerDown={(e) => startDrag(e, it, track, "start")} className="absolute inset-y-0 left-0 w-2 cursor-ew-resize bg-white/30 opacity-0 hover:opacity-100" style={{ opacity: sel ? 0.8 : undefined }} aria-label="Trim start" />
                        <span onPointerDown={(e) => startDrag(e, it, track, "end")} className="absolute inset-y-0 right-0 w-2 cursor-ew-resize bg-white/30 opacity-0 hover:opacity-100" style={{ opacity: sel ? 0.8 : undefined }} aria-label="Trim end" />
                      </>}
                      {tr && <span className="absolute inset-y-0 left-0 bg-white/25" style={{ width: (tr.to - tr.from) * zoom / 2 }} />}
                      {hasPrev && clip && (track.kind === "video" || track.kind === "overlay") && (
                        <button onPointerDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); editor.select([clip.id]); onTransition(clip.id); }} title="Transition"
                          className={`absolute left-0 top-1/2 z-10 flex h-4 w-4 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full ${clip.trans ? "bg-fuchsia-400 text-black" : "bg-black/60 text-white"}`}><ArrowLeftRight className="h-2.5 w-2.5" /></button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
          {/* playhead */}
          <div className="pointer-events-none absolute bottom-0 top-0 z-20 w-px bg-rose-400" style={{ left: head + now * zoom }}><span className="absolute -left-1.5 top-0 h-3 w-3 rounded-sm bg-rose-400" /></div>
        </div>
      </div>
    </div>
  );
}

/** A clip's waveform, drawn from its file's peaks for the part of the file it plays. */
function Wave({ peaks, clip, mediaDur }: { peaks: number[]; clip: ClipItem; mediaDur: number }) {
  const n = 120;
  const pts: number[] = [];
  for (let i = 0; i < n; i++) {
    const l = (i / n) * clip.dur;
    let s = clip.in + l * clip.speed; if (clip.reverse) s = clip.in + clip.dur * clip.speed - l * clip.speed;
    if (clip.loop && mediaDur > clip.in) s = clip.in + ((s - clip.in) % (mediaDur - clip.in));
    const idx = Math.floor((s / Math.max(0.001, mediaDur)) * peaks.length);
    pts.push(peaks[Math.max(0, Math.min(peaks.length - 1, idx))] ?? 0);
  }
  const d = pts.map((v, i) => `${(i / (n - 1)) * 100},${50 - v * 45} `).join("") + pts.map((v, i) => `${((n - 1 - i) / (n - 1)) * 100},${50 + pts[n - 1 - i] * 45} `).join("");
  return <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-x-0 bottom-0 h-3/4 w-full opacity-70"><polygon points={d} fill="rgba(255,255,255,0.55)" /></svg>;
}
