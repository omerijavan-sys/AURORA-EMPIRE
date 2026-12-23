import { useRef } from "react";
import { ImagePlus } from "lucide-react";
import { typed, useStudio } from "../ctx";
import { useEditor } from "../store";
import type { ClipItem, EffectId, TransitionId } from "../types";
import { end } from "../types";
import { Btn, Empty, Section, Slider } from "../ui";
import { FILTERS, filterById } from "../anim";
import type { Adjust } from "../types";
import { defaultAdjust } from "../types";

const EMOJI = ["🔥", "😂", "😍", "🥳", "💯", "✨", "❤️", "👍", "👏", "🙌", "😎", "🤯", "😭", "🤩", "💥", "⭐", "🎉", "🎬", "📍", "👀", "💪", "🙏", "🌍", "🇰🇪", "⚡", "🎵", "💸", "🚀", "🍿", "☀️", "🌙", "✅", "❌", "➡️", "⬇️", "💬"];

export function StickersPanel() {
  const s = useStudio(); const e = s.editor;
  const pick = useRef<HTMLInputElement>(null);
  const pics = s.media.all().filter((m) => m.kind === "image" && m.source !== "frame");
  return (
    <div>
      <input ref={pick} type="file" accept="image/png,image/webp,image/gif,image/jpeg" hidden onChange={(ev) => { const f = [...(ev.target.files ?? [])].map(typed); ev.target.value = ""; s.uploads.add(f, { then: (m) => e.addSticker(null, m.id) }); }} />
      <Section title="Stickers">
        <div className="grid grid-cols-6 gap-1">{EMOJI.map((x) => <button key={x} onClick={() => e.addSticker(x, null)} className="rounded-lg bg-white/5 py-1.5 text-xl hover:bg-white/10" aria-label={`Add ${x}`}>{x}</button>)}</div>
      </Section>
      <Section title="Your own">
        <Btn className="w-full" onClick={() => pick.current?.click()}><ImagePlus className="h-3.5 w-3.5" />Upload a PNG, WEBP or GIF sticker</Btn>
        {pics.length > 0 && <div className="flex flex-wrap gap-1">{pics.map((m) => <Btn key={m.id} onClick={() => e.addSticker(null, m.id)}>{m.name.slice(0, 18)}</Btn>)}</div>}
        <p className="text-[10px] text-white/45">Animated GIFs show their first frame.</p>
      </Section>
    </div>
  );
}

const EFFECTS: { id: EffectId; name: string; hint: string }[] = [
  { id: "shake", name: "Shake", hint: "Camera shake" }, { id: "zoomPulse", name: "Zoom pulse", hint: "Beat-like zoom" },
  { id: "glitch", name: "Glitch", hint: "Digital glitch" }, { id: "rgbSplit", name: "RGB split", hint: "Colour channels apart" },
  { id: "kenBurns", name: "Ken Burns", hint: "Slow zoom and pan, for photos" }, { id: "confetti", name: "Confetti", hint: "Falling confetti" },
];
export function EffectsPanel() {
  const s = useStudio(); const e = s.editor;
  const selected = useEditor(e, (x) => x.selected);
  useEditor(e, (x) => x.project);
  const r = selected.length === 1 ? e.find(selected[0]) : null;
  const c = r?.item.type === "clip" ? (r.item as ClipItem) : null;
  const fxItem = r?.item.type === "effect" ? r.item : null;
  return (
    <div>
      <Section title={c ? "On the selected clip" : "On everything (Effects track at the playhead)"}>
        <div className="grid grid-cols-2 gap-1.5">
          {EFFECTS.map((f) => {
            const on = c?.fx.find((x) => x.id === f.id);
            return <button key={f.id} title={f.hint} onClick={() => c ? e.update(c.id, (i) => { if (i.type !== "clip") return; i.fx = on ? i.fx.filter((x) => x.id !== f.id) : [...i.fx, { id: f.id, amount: 0.6 }]; }) : e.addEffect(f.id)}
              className={`rounded-xl border px-2 py-2 text-left text-[11px] font-semibold ${on ? "border-fuchsia-400/60 bg-fuchsia-500/15" : "border-white/10 bg-white/5 hover:bg-white/10"}`}>{f.name}<span className="block text-[9px] font-normal text-white/50">{f.hint}</span></button>;
          })}
        </div>
      </Section>
      {c && c.fx.length > 0 && <Section title="Strength">{c.fx.map((f) => <Slider key={f.id} label={EFFECTS.find((x) => x.id === f.id)?.name ?? f.id} value={f.amount} min={0} max={1}
        onLive={(v) => e.liveUpdate(c.id, (i) => { if (i.type === "clip") { const x = i.fx.find((q) => q.id === f.id); if (x) x.amount = v; } })} onDone={() => e.commit()} />)}</Section>}
      {fxItem && fxItem.type === "effect" && <Section title="Selected effect"><Slider label="Strength" value={fxItem.fx.amount} min={0} max={1} onLive={(v) => e.liveUpdate(fxItem.id, (i) => { if (i.type === "effect") i.fx.amount = v; })} onDone={() => e.commit()} /></Section>}
    </div>
  );
}

const TRANS: { id: TransitionId | "none"; name: string }[] = [
  { id: "none", name: "None" }, { id: "fade", name: "Fade" }, { id: "dissolve", name: "Dissolve" }, { id: "slideLeft", name: "Slide left" }, { id: "slideRight", name: "Slide right" },
  { id: "slideUp", name: "Slide up" }, { id: "slideDown", name: "Slide down" }, { id: "zoomIn", name: "Zoom in" }, { id: "zoomOut", name: "Zoom out" }, { id: "spin", name: "Spin" },
  { id: "glitch", name: "Glitch" }, { id: "blur", name: "Blur" }, { id: "wipeLeft", name: "Wipe left" }, { id: "wipeRight", name: "Wipe right" }, { id: "wipeUp", name: "Wipe up" }, { id: "wipeDown", name: "Wipe down" },
];
export function TransitionsPanel() {
  const s = useStudio(); const e = s.editor;
  const selected = useEditor(e, (x) => x.selected);
  useEditor(e, (x) => x.project);
  const r = selected.length === 1 ? e.find(selected[0]) : null;
  const c = r?.item.type === "clip" ? (r.item as ClipItem) : null;
  const prev = c && r ? r.track.items.find((x) => x.id !== c.id && Math.abs(end(x) - c.start) < 0.05) : null;
  if (!c || !prev) return <Empty>Select a clip that comes right after another clip on the same track (or tap ⇄ between two clips on the timeline). The transition plays across the cut.</Empty>;
  const apply = (id: TransitionId | "none", all = false) => e.edit((p) => {
    for (const t of p.tracks) if (t.kind === "video" || t.kind === "overlay") for (const i of t.items) {
      if (i.type !== "clip" || (!all && i.id !== c.id)) continue;
      if (all && !t.items.some((x) => x.id !== i.id && Math.abs(end(x) - i.start) < 0.05)) continue;
      i.trans = id === "none" ? null : { id, dur: c.trans?.dur ?? 0.6 };
    }
  });
  return (
    <div>
      <Section title="Transition into this clip">
        <div className="grid grid-cols-3 gap-1">{TRANS.map((t) => <button key={t.id} onClick={() => apply(t.id)} className={`rounded-lg border px-1.5 py-1.5 text-[10px] font-semibold ${(c.trans?.id ?? "none") === t.id ? "border-fuchsia-400/60 bg-fuchsia-500/15" : "border-white/10 bg-white/5"}`}>{t.name}</button>)}</div>
        {c.trans && <Slider label="Length" value={c.trans.dur} min={0.1} max={Math.max(0.2, Math.min(3, c.dur, prev.dur))} fmt={(v) => `${v.toFixed(1)} s`} onLive={(v) => e.liveUpdate(c.id, (i) => { if (i.type === "clip" && i.trans) i.trans.dur = v; })} onDone={() => e.commit()} />}
        {c.trans && <Btn className="w-full" onClick={() => apply(c.trans!.id, true)}>Use on every cut</Btn>}
      </Section>
    </div>
  );
}

export function FiltersPanel() {
  const s = useStudio(); const e = s.editor;
  const selected = useEditor(e, (x) => x.selected);
  useEditor(e, (x) => x.project);
  const r = selected.length === 1 ? e.find(selected[0]) : null;
  const c = r?.item.type === "clip" ? (r.item as ClipItem) : null;
  if (!c) return <Empty>Select a video or photo clip to give it a filter.</Empty>;
  return (
    <div>
      <Section title="Filters">
        <div className="grid grid-cols-3 gap-1">{FILTERS.map((f) => <button key={f.id} onClick={() => e.update(c.id, (i) => { if (i.type === "clip") i.filter = { id: f.id, amount: i.filter.amount || 1 }; })}
          className={`rounded-lg border px-1.5 py-2 text-[10px] font-semibold ${c.filter.id === f.id ? "border-fuchsia-400/60 bg-fuchsia-500/15" : "border-white/10 bg-white/5"}`}>{f.name}</button>)}</div>
        {c.filter.id !== "none" && <Slider label={`${filterById(c.filter.id).name} strength`} value={c.filter.amount} min={0} max={1} fmt={(v) => `${Math.round(v * 100)}%`} onLive={(v) => e.liveUpdate(c.id, (i) => { if (i.type === "clip") i.filter.amount = v; })} onDone={() => e.commit()} />}
        <Btn className="w-full" onClick={() => e.edit((p) => { for (const t of p.tracks) for (const i of t.items) if (i.type === "clip" && s.media.info(i.mediaId)?.kind !== "audio") i.filter = { ...c.filter }; })}>Use on every clip</Btn>
      </Section>
    </div>
  );
}

const ADJ: { k: keyof Adjust; label: string; min: number }[] = [
  { k: "brightness", label: "Brightness", min: -1 }, { k: "contrast", label: "Contrast", min: -1 }, { k: "saturation", label: "Saturation", min: -1 },
  { k: "exposure", label: "Exposure", min: -1 }, { k: "highlights", label: "Highlights", min: -1 }, { k: "shadows", label: "Shadows", min: -1 },
  { k: "temperature", label: "Temperature", min: -1 }, { k: "tint", label: "Tint", min: -1 }, { k: "sharpness", label: "Sharpness", min: 0 },
  { k: "vignette", label: "Vignette", min: 0 }, { k: "grain", label: "Grain", min: 0 }, { k: "blur", label: "Blur", min: 0 },
];
export function AdjustPanel() {
  const s = useStudio(); const e = s.editor;
  const selected = useEditor(e, (x) => x.selected);
  useEditor(e, (x) => x.project);
  const r = selected.length === 1 ? e.find(selected[0]) : null;
  const c = r?.item.type === "clip" ? (r.item as ClipItem) : null;
  if (!c) return <Empty>Select a video or photo clip to adjust its colour and light.</Empty>;
  return (
    <div>
      <Section title="Adjust" right={<button onClick={() => e.update(c.id, (i) => { if (i.type === "clip") i.adjust = defaultAdjust(); })} className="text-[10px] text-white/50">Reset</button>}>
        {ADJ.map((a) => <Slider key={a.k} label={a.label} value={c.adjust[a.k]} min={a.min} max={1} fmt={(v) => `${Math.round(v * 100)}`} onLive={(v) => e.liveUpdate(c.id, (i) => { if (i.type === "clip") i.adjust[a.k] = v; })} onDone={() => e.commit()} />)}
      </Section>
    </div>
  );
}
