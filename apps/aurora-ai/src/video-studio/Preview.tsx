import { useEffect, useRef, useState } from "react";
import { Maximize2, Pause, Play, RotateCw, SkipBack, SkipForward, Smartphone } from "lucide-react";
import type { Player } from "./player";
import { useEditor, type Editor } from "./store";
import { tfAt } from "./anim";
import { aspectRatio, fmtTime, projectDuration } from "./types";

/** The preview: the frame as it will export, with play controls, Reels/TikTok safe areas and handles to move, resize and rotate. */
export default function Preview({ editor, player }: { editor: Editor; player: Player }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const aspect = useEditor(editor, (s) => s.project.aspect);
  const playing = useEditor(editor, (s) => s.playing);
  const selected = useEditor(editor, (s) => s.selected);
  const fps = useEditor(editor, (s) => s.project.fps);
  const dur = useEditor(editor, (s) => projectDuration(s.project));
  const [now, setNow] = useState(player.now);
  const [guides, setGuides] = useState(false);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [, force] = useState(0);

  useEffect(() => { if (canvas.current) player.attach(canvas.current); }, [player]);
  useEffect(() => player.onTick((t) => setNow(t)), [player]);
  // the frame fits the space, keeping its aspect ratio
  useEffect(() => {
    const el = box.current; if (!el) return;
    const fit = () => {
      const r = el.getBoundingClientRect(), a = aspectRatio(aspect);
      const w = Math.min(r.width, r.height * a), h = w / a;
      setSize({ w, h });
    };
    fit();
    const ro = new ResizeObserver(fit); ro.observe(el);
    return () => ro.disconnect();
  }, [aspect]);
  // handles follow the selection while playing or editing
  useEffect(() => { let raf = 0; const loop = () => { force((n) => (n + 1) % 1e6); raf = requestAnimationFrame(loop); }; if (selected.length) raf = requestAnimationFrame(loop); return () => cancelAnimationFrame(raf); }, [selected.length]);

  const scale = player.comp ? size.w / player.comp.w : 1;
  const sel = selected.length === 1 ? player.placed.find((p) => p.id === selected[0]) : undefined;

  /** Picks the topmost item under a point of the frame. */
  const pick = (px: number, py: number) => {
    for (let i = player.placed.length - 1; i >= 0; i--) {
      const p = player.placed[i];
      const a = (-p.rotation * Math.PI) / 180, dx = px - p.cx, dy = py - p.cy;
      const lx = dx * Math.cos(a) - dy * Math.sin(a), ly = dx * Math.sin(a) + dy * Math.cos(a);
      if (Math.abs(lx) <= p.w / 2 && Math.abs(ly) <= p.h / 2) return p.id;
    }
    return null;
  };
  type Drag = { mode: "move" | "scale" | "rotate"; id: string; sx: number; sy: number; x0: number; y0: number; s0: number; r0: number; cx: number; cy: number };
  const drag = useRef<Drag | null>(null);
  const frameXY = (e: React.PointerEvent) => { const r = canvas.current!.getBoundingClientRect(); return { x: (e.clientX - r.left) / scale, y: (e.clientY - r.top) / scale }; };
  const setTf = (id: string, patch: Partial<Record<"x" | "y" | "scale" | "rotation", number>>) => {
    editor.liveUpdate(id, (it) => {
      const local = player.now - it.start;
      for (const [k, v] of Object.entries(patch) as ["x" | "y" | "scale" | "rotation", number][]) {
        const keys = it.keys[k];
        if (keys?.length) { const near = keys.find((q) => Math.abs(q.t - local) < 0.03); if (near) near.v = v; else { keys.push({ t: local, v, e: "inOut" }); keys.sort((a, b) => a.t - b.t); } }
        else it.tf[k] = v;
      }
    });
  };
  const down = (e: React.PointerEvent, mode: Drag["mode"] = "move") => {
    if (!player.comp) return;
    const { x, y } = frameXY(e);
    const id = mode === "move" ? pick(x, y) : selected[0];
    if (!id) { editor.select([]); return; }
    const r = editor.find(id); if (!r || r.track.locked) { editor.select([id]); return; }
    if (mode === "move" && !selected.includes(id)) editor.select([id]);
    const tf = tfAt(r.item, player.now); const pl = player.placed.find((p) => p.id === id);
    drag.current = { mode, id, sx: x, sy: y, x0: tf.x, y0: tf.y, s0: tf.scale, r0: tf.rotation, cx: pl?.cx ?? x, cy: pl?.cy ?? y };
    editor.begin();
    (e.target as Element).setPointerCapture(e.pointerId);
    e.stopPropagation();
  };
  const move = (e: React.PointerEvent) => {
    const d = drag.current; if (!d || !player.comp) return;
    const { x, y } = frameXY(e); const W = player.comp.w, H = player.comp.h;
    if (d.mode === "move") {
      let nx = d.x0 + (x - d.sx) / W, ny = d.y0 + (y - d.sy) / H;
      if (Math.abs(nx - 0.5) < 0.012) nx = 0.5; if (Math.abs(ny - 0.5) < 0.012) ny = 0.5;   // snap to centre
      setTf(d.id, { x: nx, y: ny });
    } else if (d.mode === "scale") {
      const r0 = Math.hypot(d.sx - d.cx, d.sy - d.cy), r1 = Math.hypot(x - d.cx, y - d.cy);
      setTf(d.id, { scale: Math.max(0.05, Math.min(10, d.s0 * (r1 / Math.max(1, r0)))) });
    } else {
      const a0 = Math.atan2(d.sy - d.cy, d.sx - d.cx), a1 = Math.atan2(y - d.cy, x - d.cx);
      let deg = d.r0 + ((a1 - a0) * 180) / Math.PI;
      for (const snap of [-180, -90, 0, 90, 180]) if (Math.abs(deg - snap) < 3) deg = snap;
      setTf(d.id, { rotation: Math.round(deg * 10) / 10 });
    }
  };
  const up = () => { if (drag.current) { drag.current = null; editor.commit(); } };

  const full = () => { const el = wrap.current as (HTMLElement & { webkitRequestFullscreen?: () => void }) | null; if (!el) return; if (document.fullscreenElement) void document.exitFullscreen(); else if (el.requestFullscreen) void el.requestFullscreen(); else el.webkitRequestFullscreen?.(); };

  return (
    <div ref={wrap} className="flex h-full min-h-0 flex-col bg-black/40">
      <div ref={box} className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden p-2">
        <div className="relative" style={{ width: size.w, height: size.h }}>
          <canvas ref={canvas} className="h-full w-full touch-none rounded-md bg-black shadow-2xl" onPointerDown={(e) => down(e)} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
            aria-label="Preview. Tap something to select it, drag to move it." />
          {guides && aspect === "9:16" && (
            <div className="pointer-events-none absolute inset-0 rounded-md">
              <div className="absolute inset-x-0 top-0 h-[13%] border-b border-dashed border-cyan-300/60 bg-cyan-300/10" />
              <div className="absolute inset-x-0 bottom-0 h-[22%] border-t border-dashed border-cyan-300/60 bg-cyan-300/10" />
              <div className="absolute bottom-[22%] right-0 top-[40%] w-[14%] border-l border-dashed border-cyan-300/60 bg-cyan-300/10" />
              <p className="absolute left-1 top-1 text-[9px] text-cyan-100">Reels and TikTok cover these areas</p>
            </div>
          )}
          {guides && aspect !== "9:16" && <div className="pointer-events-none absolute inset-[5%] rounded border border-dashed border-cyan-300/60" />}
          {sel && (
            <div className="pointer-events-none absolute left-0 top-0" style={{ transform: `translate(${sel.cx * scale}px, ${sel.cy * scale}px) rotate(${sel.rotation}deg)` }}>
              <div className="absolute border-2 border-fuchsia-400" style={{ left: -(sel.w * scale) / 2, top: -(sel.h * scale) / 2, width: sel.w * scale, height: sel.h * scale }}>
                <span onPointerDown={(e) => down(e, "scale")} onPointerMove={move} onPointerUp={up} className="pointer-events-auto absolute -bottom-2.5 -right-2.5 h-5 w-5 cursor-nwse-resize touch-none rounded-full border-2 border-fuchsia-400 bg-white" aria-label="Resize" />
                <span onPointerDown={(e) => down(e, "rotate")} onPointerMove={move} onPointerUp={up} className="pointer-events-auto absolute -top-8 left-1/2 flex h-6 w-6 -translate-x-1/2 cursor-grab touch-none items-center justify-center rounded-full border-2 border-fuchsia-400 bg-white text-black" aria-label="Rotate"><RotateCw className="h-3 w-3" /></span>
              </div>
            </div>
          )}
        </div>
      </div>
      <div className="flex items-center justify-between gap-2 px-3 py-1.5 text-white">
        <span className="w-32 font-mono text-[11px] tabular-nums text-white/70">{fmtTime(now, fps)} / {fmtTime(dur, fps)}</span>
        <div className="flex items-center gap-1">
          <button onClick={() => player.step(-1)} aria-label="Back one frame" className="rounded-full p-2 hover:bg-white/10"><SkipBack className="h-4 w-4" /></button>
          <button onClick={() => player.toggle()} aria-label={playing ? "Pause" : "Play"} className="rounded-full bg-white p-2.5 text-black">{playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}</button>
          <button onClick={() => player.step(1)} aria-label="Forward one frame" className="rounded-full p-2 hover:bg-white/10"><SkipForward className="h-4 w-4" /></button>
        </div>
        <div className="flex w-32 justify-end gap-1">
          <button onClick={() => setGuides(!guides)} aria-pressed={guides} title="Safe areas for Reels and TikTok" className={`rounded-full p-2 ${guides ? "bg-cyan-400/25 text-cyan-100" : "hover:bg-white/10"}`}><Smartphone className="h-4 w-4" /></button>
          <button onClick={full} title="Full screen" className="rounded-full p-2 hover:bg-white/10"><Maximize2 className="h-4 w-4" /></button>
        </div>
      </div>
    </div>
  );
}
