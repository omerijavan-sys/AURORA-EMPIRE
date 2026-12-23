import { FlipHorizontal, FlipVertical, Pause, Repeat, Rewind, Scissors, Snowflake, Trash2, Copy } from "lucide-react";
import { useStudio } from "../ctx";
import { useEditor } from "../store";
import { keyed, tfAt } from "../anim";
import type { BlendMode, ClipItem, Ease, Item, KeyProp, MaskShape } from "../types";
import { Btn, Color, Empty, Section, Select, Slider, Toggle } from "../ui";

const BLENDS: { v: BlendMode; label: string }[] = [
  { v: "normal", label: "Normal" }, { v: "multiply", label: "Multiply" }, { v: "screen", label: "Screen" }, { v: "overlay", label: "Overlay" }, { v: "darken", label: "Darken" },
  { v: "lighten", label: "Lighten" }, { v: "add", label: "Add" }, { v: "difference", label: "Difference" }, { v: "softLight", label: "Soft light" }, { v: "hardLight", label: "Hard light" },
  { v: "colorDodge", label: "Colour dodge" }, { v: "colorBurn", label: "Colour burn" },
];
const EASES: { v: Ease; label: string }[] = [{ v: "linear", label: "Linear" }, { v: "in", label: "Ease in" }, { v: "out", label: "Ease out" }, { v: "inOut", label: "Ease in and out" }, { v: "hold", label: "Hold" }];
const SPEEDS = [0.1, 0.25, 0.5, 0.75, 1, 1.5, 2, 3, 5, 10];

/** The selected item: position, scale, rotation and opacity (with keyframes), speed, crop, blend, chroma key and mask. */
export default function EditPanel() {
  const s = useStudio(); const e = s.editor;
  const selected = useEditor(e, (x) => x.selected);
  const project = useEditor(e, (x) => x.project);
  const r = selected.length === 1 ? e.find(selected[0], project) : null;
  if (!r) return <Empty>{selected.length > 1 ? `${selected.length} items selected. Split, copy, duplicate or delete them with the buttons below the preview.` : "Select something on the timeline or in the preview to edit it."}</Empty>;
  const it = r.item, c = it.type === "clip" ? (it as ClipItem) : null;
  const m = c ? s.media.info(c.mediaId) : undefined;
  const visual = !(c && m?.kind === "audio") && it.type !== "effect";
  const local = s.player.now - it.start;
  const tf = tfAt(it, s.player.now);
  const keyState = (p: KeyProp) => { const k = it.keys[p]; return k?.length ? (k.some((q) => Math.abs(q.t - local) < 0.03) ? true : false) : null; };
  const liveProp = (p: KeyProp, v: number) => e.liveUpdate(it.id, (i: Item) => {
    const keys = i.keys[p];
    if (keys?.length) { const k = keys.find((q) => Math.abs(q.t - local) < 0.03); if (k) k.v = v; else { keys.push({ t: Math.max(0, Math.min(i.dur, local)), v, e: "inOut" }); keys.sort((a, b) => a.t - b.t); } }
    else if (p === "volume") { if (i.type === "clip") i.audio.volume = v; }
    else (i.tf as unknown as Record<string, number>)[p] = v;
  });
  const done = () => e.commit();
  const set = (f: (i: ClipItem) => void) => c && e.update(c.id, (i) => { if (i.type === "clip") f(i); });
  const live = (f: (i: ClipItem) => void) => c && e.liveUpdate(c.id, (i) => { if (i.type === "clip") f(i); });
  const keyAt = (Object.keys(it.keys) as KeyProp[]).flatMap((p) => (it.keys[p] ?? []).filter((k) => Math.abs(k.t - local) < 0.03).map((k) => ({ p, k })));
  const inside = local >= 0 && local <= it.dur;

  return (
    <div>
      <div className="mb-3 grid grid-cols-4 gap-1">
        <Btn onClick={() => e.split(s.player.now)} title="Split at the playhead (S)"><Scissors className="h-3.5 w-3.5" /></Btn>
        <Btn onClick={() => e.duplicate()} title="Duplicate (Ctrl+D)"><Copy className="h-3.5 w-3.5" /></Btn>
        <Btn onClick={() => e.remove(undefined, true)} title="Delete and close the gap (Shift+Delete)">Ripple</Btn>
        <Btn tone="danger" onClick={() => e.remove()} title="Delete"><Trash2 className="h-3.5 w-3.5" /></Btn>
      </div>
      {visual && (
        <Section title="Position and size" right={!inside ? <span className="text-[10px] text-amber-200">Move the playhead over it to add keyframes</span> : null}>
          <Slider label="Position X" value={tf.x} min={-0.5} max={1.5} keyed={keyState("x")} onKey={inside ? () => e.setKey(it.id, "x", tf.x, keyState("x") !== true) : undefined} onLive={(v) => liveProp("x", v)} onDone={done} />
          <Slider label="Position Y" value={tf.y} min={-0.5} max={1.5} keyed={keyState("y")} onKey={inside ? () => e.setKey(it.id, "y", tf.y, keyState("y") !== true) : undefined} onLive={(v) => liveProp("y", v)} onDone={done} />
          <Slider label="Scale" value={tf.scale} min={0.05} max={5} fmt={(v) => `${Math.round(v * 100)}%`} keyed={keyState("scale")} onKey={inside ? () => e.setKey(it.id, "scale", tf.scale, keyState("scale") !== true) : undefined} onLive={(v) => liveProp("scale", v)} onDone={done} />
          <Slider label="Rotation" value={tf.rotation} min={-180} max={180} step={0.5} fmt={(v) => `${v}°`} keyed={keyState("rotation")} onKey={inside ? () => e.setKey(it.id, "rotation", tf.rotation, keyState("rotation") !== true) : undefined} onLive={(v) => liveProp("rotation", v)} onDone={done} />
          <Slider label="Opacity" value={tf.opacity} min={0} max={1} fmt={(v) => `${Math.round(v * 100)}%`} keyed={keyState("opacity")} onKey={inside ? () => e.setKey(it.id, "opacity", tf.opacity, keyState("opacity") !== true) : undefined} onLive={(v) => liveProp("opacity", v)} onDone={done} />
          {keyAt.length > 0 && <Select label="Keyframe easing" value={keyAt[0].k.e} options={EASES} onChange={(v) => e.update(it.id, (i) => { for (const { p } of keyAt) for (const k of i.keys[p] ?? []) if (Math.abs(k.t - local) < 0.03) k.e = v; })} />}
          <div className="flex gap-1">
            <Btn onClick={() => e.update(it.id, (i) => { i.tf.flipH = !i.tf.flipH; })} className={it.tf.flipH ? "!bg-fuchsia-500/30" : ""}><FlipHorizontal className="h-3.5 w-3.5" />Flip</Btn>
            <Btn onClick={() => e.update(it.id, (i) => { i.tf.flipV = !i.tf.flipV; })} className={it.tf.flipV ? "!bg-fuchsia-500/30" : ""}><FlipVertical className="h-3.5 w-3.5" />Flip</Btn>
            <Btn onClick={() => e.update(it.id, (i) => { i.tf = { ...i.tf, x: 0.5, y: 0.5, scale: 1, rotation: 0, opacity: 1 }; for (const p of ["x", "y", "scale", "rotation", "opacity"] as KeyProp[]) delete i.keys[p]; })}>Reset</Btn>
          </div>
          {"blend" in it && <Select label="Blend" value={(it as { blend: BlendMode }).blend} options={BLENDS} onChange={(v) => e.update(it.id, (i) => { (i as { blend: BlendMode }).blend = v; })} />}
        </Section>
      )}
      {c && m?.kind !== "image" && (
        <Section title="Speed">
          <div className="flex flex-wrap gap-1">{SPEEDS.map((v) => <button key={v} onClick={() => e.setSpeed(c.id, v)} className={`rounded-lg px-2 py-1 text-[10px] font-semibold ${Math.abs(c.speed - v) < 1e-3 ? "bg-fuchsia-500/30" : "bg-white/10"}`}>{v}×</button>)}</div>
          <Slider label="Speed" value={Math.log10(c.speed)} min={-1} max={1} step={0.01} fmt={() => `${c.speed.toFixed(2)}×`} onLive={(v) => e.liveUpdate(c.id, (i) => { if (i.type !== "clip") return; const span = i.freeze ? 0 : i.dur * i.speed; i.speed = Math.round(Math.pow(10, v) * 100) / 100; if (!i.freeze) i.dur = Math.max(0.05, span / i.speed); })} onDone={done} />
          <Toggle label="Keep the voice's pitch" on={c.audio.keepPitch} onChange={(v) => set((i) => { i.audio.keepPitch = v; })} />
          <div className="grid grid-cols-3 gap-1">
            <Btn onClick={() => set((i) => { i.reverse = !i.reverse; })} className={c.reverse ? "!bg-fuchsia-500/30" : ""}><Rewind className="h-3.5 w-3.5" />Reverse</Btn>
            <Btn onClick={() => set((i) => { i.loop = !i.loop; })} className={c.loop ? "!bg-fuchsia-500/30" : ""}><Repeat className="h-3.5 w-3.5" />Loop</Btn>
            <Btn onClick={() => e.freezeFrame(c.id)} title="A 2-second still of the frame at the playhead"><Snowflake className="h-3.5 w-3.5" />Freeze</Btn>
          </div>
          {c.freeze && <p className="flex items-center gap-1 text-[10px] text-white/50"><Pause className="h-3 w-3" />This is a still frame. Drag its end to make it longer.</p>}
        </Section>
      )}
      {c && visual && (
        <>
          <Section title="Crop">
            {(["l", "r", "t", "b"] as const).map((k) => <Slider key={k} label={{ l: "Left", r: "Right", t: "Top", b: "Bottom" }[k]} value={c.crop[k]} min={0} max={0.45} fmt={(v) => `${Math.round(v * 100)}%`} onLive={(v) => live((i) => { i.crop[k] = v; })} onDone={done} />)}
          </Section>
          <Section title="Green screen (chroma key)">
            <Toggle label="Remove a colour" on={c.chroma.on} onChange={(v) => set((i) => { i.chroma.on = v; })} />
            {c.chroma.on && <>
              <Color label="Colour to remove" value={c.chroma.color} onChange={(v) => set((i) => { i.chroma.color = v; })} />
              <Slider label="Tolerance" value={c.chroma.tolerance} min={0} max={0.8} onLive={(v) => live((i) => { i.chroma.tolerance = v; })} onDone={done} />
              <Slider label="Edge softness" value={c.chroma.softness} min={0} max={0.5} onLive={(v) => live((i) => { i.chroma.softness = v; })} onDone={done} />
              <Slider label="Remove green spill" value={c.chroma.spill} min={0} max={1} onLive={(v) => live((i) => { i.chroma.spill = v; })} onDone={done} />
            </>}
          </Section>
          <Section title="Mask">
            <Select label="Shape" value={c.mask.shape} options={[{ v: "none" as MaskShape, label: "None" }, { v: "rect", label: "Rectangle" }, { v: "circle", label: "Circle" }, { v: "linear", label: "Line" }]} onChange={(v) => set((i) => { i.mask.shape = v; })} />
            {c.mask.shape !== "none" && <>
              <Slider label="Centre X" value={c.mask.x} min={0} max={1} onLive={(v) => live((i) => { i.mask.x = v; })} onDone={done} />
              <Slider label="Centre Y" value={c.mask.y} min={0} max={1} onLive={(v) => live((i) => { i.mask.y = v; })} onDone={done} />
              {c.mask.shape !== "linear" && <><Slider label="Width" value={c.mask.w} min={0.02} max={1.5} onLive={(v) => live((i) => { i.mask.w = v; })} onDone={done} />
                <Slider label="Height" value={c.mask.h} min={0.02} max={1.5} onLive={(v) => live((i) => { i.mask.h = v; })} onDone={done} /></>}
              <Slider label="Angle" value={c.mask.angle} min={-180} max={180} step={1} fmt={(v) => `${v}°`} onLive={(v) => live((i) => { i.mask.angle = v; })} onDone={done} />
              <Slider label="Feather" value={c.mask.feather} min={0} max={0.3} onLive={(v) => live((i) => { i.mask.feather = v; })} onDone={done} />
              <Toggle label="Invert" on={c.mask.invert} onChange={(v) => set((i) => { i.mask.invert = v; })} />
            </>}
          </Section>
        </>
      )}
      {c && <p className="text-[10px] text-white/40">Volume {Math.round(keyed(c.keys.volume, local, c.audio.volume) * 100)}%. Sound settings are under Audio.</p>}
    </div>
  );
}
