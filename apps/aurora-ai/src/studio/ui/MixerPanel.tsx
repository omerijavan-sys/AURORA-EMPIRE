/** The mixer: a strip a track (fader with meter, pan, low/mid/high EQ, reverb, delay, compressor, input gain, mute, solo) and the master. */
import { useCallback, useMemo } from "react";
import { useEd } from "./context";
import { useStore, mapTrack } from "../store";
import { level } from "../engine/mixer";
import type { Track } from "../types";
import { Fader, Knob } from "./controls";

const pct = (v: number) => `${Math.round(v * 100)}%`;
const db = (v: number) => `${v > 0 ? "+" : ""}${v.toFixed(1)} dB`;

export default function MixerPanel() {
  const { store, engine } = useEd();
  const tracks = useStore(store, (s) => s.doc.tracks);
  const master = useStore(store, (s) => s.doc.master.volume);
  const buf = useMemo(() => new Float32Array(1024), []);
  const masterMeter = useCallback(() => level(engine.mixer.meter, buf), [engine, buf]);
  return (
    <div className="flex h-full min-h-0 items-start gap-1.5 overflow-auto p-2">
      {tracks.map((t) => <Strip key={t.id} t={t} />)}
      {!tracks.length && <p className="p-4 text-xs text-zinc-500">Add a track to mix it.</p>}
      <div className="ml-auto flex w-24 shrink-0 flex-col self-stretch items-center gap-1 rounded-lg border border-cyan-400/30 bg-[#12121a] p-2">
        <span className="text-[10px] font-bold uppercase tracking-wider text-cyan-200">Master</span>
        <Fader label="Master volume" value={master} onChange={(v) => store.doc((d) => ({ ...d, master: { volume: v } }), "master")} meter={masterMeter} height={140} />
        <span className="text-[9px] text-zinc-500">Limiter on</span>
      </div>
    </div>
  );
}

function Strip({ t }: { t: Track }) {
  const { store, engine, sel, select } = useEd();
  const set = (patch: Partial<Track>, merge: string) => store.doc((d) => mapTrack(d, t.id, (x) => ({ ...x, ...patch })), `${merge}-${t.id}`);
  const buf = useMemo(() => new Float32Array(512), []);
  const meter = useCallback(() => { const ch = engine.mixer.channel(t.id); return ch ? level(ch.meter, buf) : 0; }, [engine, t.id, buf]);
  return (
    <div onClick={() => select(t.id, sel.clip)} className={`flex w-[172px] shrink-0 flex-col gap-1 rounded-lg border p-1.5 ${sel.track === t.id ? "border-white/30 bg-[#1b1b26]" : "border-white/10 bg-[#13131a]"}`}>
      <div className="flex w-full items-center gap-1"><span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: t.color }} /><span className="truncate text-[11px] font-semibold text-zinc-100">{t.name}</span></div>
      <div className="flex gap-1.5">
        <div className="grid grid-cols-3 gap-x-1 gap-y-0.5">
          <Knob label="Low" value={t.eq.low} min={-24} max={24} step={0.5} reset={0} format={db} onChange={(v) => set({ eq: { ...t.eq, low: v } }, "eql")} color="#f59e0b" />
          <Knob label="Mid" value={t.eq.mid} min={-24} max={24} step={0.5} reset={0} format={db} onChange={(v) => set({ eq: { ...t.eq, mid: v } }, "eqm")} color="#f59e0b" />
          <Knob label="High" value={t.eq.high} min={-24} max={24} step={0.5} reset={0} format={db} onChange={(v) => set({ eq: { ...t.eq, high: v } }, "eqh")} color="#f59e0b" />
          <Knob label="Verb" value={t.reverb} min={0} max={1} reset={0} format={pct} onChange={(v) => set({ reverb: v }, "rv")} color="#a78bfa" />
          <Knob label="Delay" value={t.delay} min={0} max={1} reset={0} format={pct} onChange={(v) => set({ delay: v }, "dl")} color="#a78bfa" />
          <Knob label="Comp" value={t.comp} min={0} max={1} reset={0} format={pct} onChange={(v) => set({ comp: v }, "cp")} color="#34d399" />
          <Knob label="Pan" value={t.pan} min={-1} max={1} reset={0} format={(v) => v === 0 ? "Center" : `${pct(Math.abs(v))} ${v < 0 ? "L" : "R"}`} onChange={(v) => set({ pan: v }, "pan")} />
          <Knob label="Gain" value={t.gain} min={0} max={4} reset={1} format={(v) => `${(20 * Math.log10(Math.max(v, 0.0001))).toFixed(1)} dB`} onChange={(v) => set({ gain: v }, "gain")} color="#f472b6" />
        </div>
        <div className="flex flex-col items-center gap-1">
          <Fader label={`Volume of ${t.name}`} value={t.volume} onChange={(v) => set({ volume: v }, "vol")} meter={meter} height={120} />
          <div className="flex gap-0.5">
            <button aria-pressed={t.mute} aria-label={`Mute ${t.name}`} onClick={() => store.doc((d) => mapTrack(d, t.id, (x) => ({ ...x, mute: !x.mute })))} className={`h-5 w-5 rounded text-[10px] font-bold ${t.mute ? "bg-amber-400 text-black" : "bg-white/10 text-zinc-300"}`}>M</button>
            <button aria-pressed={t.solo} aria-label={`Solo ${t.name}`} onClick={() => store.doc((d) => mapTrack(d, t.id, (x) => ({ ...x, solo: !x.solo })))} className={`h-5 w-5 rounded text-[10px] font-bold ${t.solo ? "bg-cyan-400 text-black" : "bg-white/10 text-zinc-300"}`}>S</button>
          </div>
        </div>
      </div>
    </div>
  );
}
