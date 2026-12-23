import { AlignCenter, AlignLeft, AlignRight, Bold, Italic, Type } from "lucide-react";
import { useStudio } from "../ctx";
import { FONTS } from "../render/text";
import { useEditor } from "../store";
import type { Anim, AnimIn, AnimLoop, TextItem, TextStyle } from "../types";
import { defaultTextStyle } from "../types";
import { Btn, Color, Section, Select, Slider, Toggle } from "../ui";

const PRESETS: { name: string; text: string; style: Partial<TextStyle>; y: number; anim?: Partial<Anim> }[] = [
  { name: "Title", text: "Title", style: { size: 0.1, bold: true }, y: 0.4, anim: { in: "pop" } },
  { name: "Subtitle", text: "Subtitle", style: { size: 0.055, bold: false }, y: 0.55, anim: { in: "fade" } },
  { name: "Body", text: "Your text", style: { size: 0.045, bold: false, shadow: { on: false, color: "#000000", blur: 0.3, x: 0, y: 0.04 } }, y: 0.5 },
  { name: "Lower third", text: "Name\nRole", style: { size: 0.045, align: "left", box: { on: true, color: "#0f0d26", opacity: 0.8, pad: 0.35, radius: 0.15 } }, y: 0.8, anim: { in: "slideLeft", out: "fade" } },
  { name: "Neon", text: "NEON", style: { size: 0.09, color: "#f0abfc", shadow: { on: true, color: "#d946ef", blur: 0.6, x: 0, y: 0 } }, y: 0.5, anim: { loop: "pulse" } },
  { name: "Boxed", text: "Boxed", style: { size: 0.06, color: "#000000", box: { on: true, color: "#facc15", opacity: 1, pad: 0.3, radius: 0.2 }, shadow: { on: false, color: "#000000", blur: 0, x: 0, y: 0 } }, y: 0.3, anim: { in: "bounce" } },
  { name: "Outline", text: "OUTLINE", style: { size: 0.08, color: "#ffffff", stroke: { on: true, color: "#000000", width: 0.1 } }, y: 0.5 },
  { name: "Typewriter", text: "Typing…", style: { size: 0.05, font: "Mono" }, y: 0.5, anim: { in: "typewriter", inDur: 1.2 } },
];
const ANIMS_IN: { v: AnimIn; label: string }[] = [{ v: "none", label: "None" }, { v: "fade", label: "Fade" }, { v: "typewriter", label: "Typewriter" }, { v: "pop", label: "Pop" }, { v: "slideUp", label: "Slide up" }, { v: "slideLeft", label: "Slide left" }, { v: "bounce", label: "Bounce" }];
const LOOPS: { v: AnimLoop; label: string }[] = [{ v: "none", label: "None" }, { v: "pulse", label: "Pulse" }, { v: "wiggle", label: "Wiggle" }, { v: "float", label: "Float" }, { v: "blink", label: "Blink" }];
const SPOTS: { label: string; x: number; y: number }[] = [{ label: "Top", x: 0.5, y: 0.15 }, { label: "Centre", x: 0.5, y: 0.5 }, { label: "Bottom", x: 0.5, y: 0.82 }, { label: "Top left", x: 0.25, y: 0.15 }, { label: "Bottom left", x: 0.28, y: 0.85 }, { label: "Bottom right", x: 0.72, y: 0.85 }];

/** The style controls, shared by text items and the caption style. */
export function StyleEditor({ st, onLive, onDone }: { st: TextStyle; onLive: (f: (s: TextStyle) => void) => void; onDone: () => void }) {
  const set = (f: (s: TextStyle) => void) => { onLive(f); onDone(); };
  return (
    <>
      <Select label="Font" value={st.font} options={FONTS.map((f) => ({ v: f.id, label: f.name }))} onChange={(v) => set((s) => { s.font = v; })} />
      <Slider label="Size" value={st.size} min={0.02} max={0.2} step={0.002} fmt={(v) => `${Math.round(v * 1000) / 10}%`} onLive={(v) => onLive((s) => { s.size = v; })} onDone={onDone} />
      <Color label="Colour" value={st.color} onChange={(v) => set((s) => { s.color = v; })} />
      <div className="flex gap-1">
        <Btn onClick={() => set((s) => { s.bold = !s.bold; })} className={st.bold ? "!bg-fuchsia-500/30" : ""}><Bold className="h-3.5 w-3.5" /></Btn>
        <Btn onClick={() => set((s) => { s.italic = !s.italic; })} className={st.italic ? "!bg-fuchsia-500/30" : ""}><Italic className="h-3.5 w-3.5" /></Btn>
        {(["left", "center", "right"] as const).map((a) => { const I = a === "left" ? AlignLeft : a === "center" ? AlignCenter : AlignRight; return <Btn key={a} onClick={() => set((s) => { s.align = a; })} className={st.align === a ? "!bg-fuchsia-500/30" : ""}><I className="h-3.5 w-3.5" /></Btn>; })}
      </div>
      <Slider label="Letter spacing" value={st.letter} min={-0.05} max={0.5} onLive={(v) => onLive((s) => { s.letter = v; })} onDone={onDone} />
      <Slider label="Line spacing" value={st.line} min={0.8} max={2.5} onLive={(v) => onLive((s) => { s.line = v; })} onDone={onDone} />
      <Toggle label="Outline" on={st.stroke.on} onChange={(v) => set((s) => { s.stroke.on = v; })} />
      {st.stroke.on && <><Color label="Outline colour" value={st.stroke.color} onChange={(v) => set((s) => { s.stroke.color = v; })} />
        <Slider label="Outline width" value={st.stroke.width} min={0.01} max={0.3} onLive={(v) => onLive((s) => { s.stroke.width = v; })} onDone={onDone} /></>}
      <Toggle label="Shadow" on={st.shadow.on} onChange={(v) => set((s) => { s.shadow.on = v; })} />
      {st.shadow.on && <><Color label="Shadow colour" value={st.shadow.color} onChange={(v) => set((s) => { s.shadow.color = v; })} />
        <Slider label="Shadow blur" value={st.shadow.blur} min={0} max={1} onLive={(v) => onLive((s) => { s.shadow.blur = v; })} onDone={onDone} />
        <Slider label="Shadow distance" value={st.shadow.y} min={-0.2} max={0.2} onLive={(v) => onLive((s) => { s.shadow.y = v; })} onDone={onDone} /></>}
      <Toggle label="Background box" on={st.box.on} onChange={(v) => set((s) => { s.box.on = v; })} />
      {st.box.on && <><Color label="Box colour" value={st.box.color} onChange={(v) => set((s) => { s.box.color = v; })} />
        <Slider label="Box opacity" value={st.box.opacity} min={0} max={1} onLive={(v) => onLive((s) => { s.box.opacity = v; })} onDone={onDone} />
        <Slider label="Box padding" value={st.box.pad} min={0} max={1} onLive={(v) => onLive((s) => { s.box.pad = v; })} onDone={onDone} />
        <Slider label="Box corners" value={st.box.radius} min={0} max={1} onLive={(v) => onLive((s) => { s.box.radius = v; })} onDone={onDone} /></>}
    </>
  );
}

export default function TextPanel() {
  const s = useStudio(); const e = s.editor;
  const selected = useEditor(e, (x) => x.selected);
  const project = useEditor(e, (x) => x.project);
  const r = selected.length === 1 ? e.find(selected[0], project) : null;
  const t = r?.item.type === "text" ? (r.item as TextItem) : null;
  const live = (f: (i: TextItem) => void) => t && e.liveUpdate(t.id, (i) => { if (i.type === "text") f(i); });
  const done = () => e.commit();
  const set = (f: (i: TextItem) => void) => t && e.update(t.id, (i) => { if (i.type === "text") f(i); });
  return (
    <div>
      <Section title="Add text">
        <div className="grid grid-cols-2 gap-1.5">
          {PRESETS.map((p) => (
            <button key={p.name} onClick={() => e.addText(p.text, { style: { ...defaultTextStyle(), ...JSON.parse(JSON.stringify(p.style)) }, anim: { in: "none", out: "none", loop: "none", inDur: 0.4, outDur: 0.4, ...p.anim }, tf: { x: 0.5, y: p.y, scale: 1, rotation: 0, opacity: 1, flipH: false, flipV: false } })}
              className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-2 py-2 text-left text-[11px] font-semibold hover:bg-white/10"><Type className="h-3.5 w-3.5 text-amber-300" />{p.name}</button>
          ))}
        </div>
      </Section>
      {t ? (
        <>
          <Section title="Text">
            <textarea value={t.text} rows={3} onChange={(ev) => live((i) => { i.text = ev.target.value; })} onBlur={done}
              className="w-full rounded-xl border border-white/10 bg-white/5 p-2 text-xs text-white outline-none" />
          </Section>
          <Section title="Style"><StyleEditor st={t.style} onLive={(f) => live((i) => f(i.style))} onDone={done} /></Section>
          <Section title="Animation">
            <Select label="In" value={t.anim.in} options={ANIMS_IN} onChange={(v) => set((i) => { i.anim.in = v; })} />
            <Slider label="In length" value={t.anim.inDur} min={0.1} max={3} fmt={(v) => `${v.toFixed(1)} s`} onLive={(v) => live((i) => { i.anim.inDur = v; })} onDone={done} />
            <Select label="Out" value={t.anim.out} options={ANIMS_IN.filter((a) => a.v !== "typewriter")} onChange={(v) => set((i) => { i.anim.out = v; })} />
            <Slider label="Out length" value={t.anim.outDur} min={0.1} max={3} fmt={(v) => `${v.toFixed(1)} s`} onLive={(v) => live((i) => { i.anim.outDur = v; })} onDone={done} />
            <Select label="Loop" value={t.anim.loop} options={LOOPS} onChange={(v) => set((i) => { i.anim.loop = v; })} />
          </Section>
          <Section title="Position">
            <div className="grid grid-cols-3 gap-1">{SPOTS.map((p) => <Btn key={p.label} onClick={() => set((i) => { i.tf.x = p.x; i.tf.y = p.y; delete i.keys.x; delete i.keys.y; })}>{p.label}</Btn>)}</div>
          </Section>
        </>
      ) : <p className="text-[11px] text-white/50">Select a text on the timeline or the preview to edit its words, style and animation.</p>}
    </div>
  );
}
export { ANIMS_IN, LOOPS };
