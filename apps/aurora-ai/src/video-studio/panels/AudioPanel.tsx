import { useEffect, useRef, useState } from "react";
import { Flag, Mic, Music, Square, Upload } from "lucide-react";
import { toast } from "sonner";
import { tts } from "../api";
import { handleError, typed, useStudio } from "../ctx";
import { useEditor } from "../store";
import type { ClipItem } from "../types";
import { Btn, Empty, Section, Slider, Toggle, Select } from "../ui";
import { keyed } from "../anim";

/** Music, voiceover (recorded or spoken by Aurora), markers, and the selected clip's sound. */
export default function AudioPanel() {
  const s = useStudio(); const e = s.editor;
  const selected = useEditor(e, (x) => x.selected);
  useEditor(e, (x) => x.project);
  const pick = useRef<HTMLInputElement>(null);
  const [rec, setRec] = useState<{ r: MediaRecorder; at: number; started: number } | null>(null);
  const [secs, setSecs] = useState(0);
  const [text, setText] = useState("");
  const [voice, setVoice] = useState(s.setup.voices[0] ?? "Kore");
  const [speaking, setSpeaking] = useState(false);
  useEffect(() => { if (!rec) return; const t = setInterval(() => setSecs((Date.now() - rec.started) / 1000), 250); return () => clearInterval(t); }, [rec]);

  const startRec = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      const type = ["audio/webm;codecs=opus", "audio/mp4", "audio/webm"].find((t) => MediaRecorder.isTypeSupported?.(t)) ?? "";
      const r = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
      const chunks: Blob[] = []; const at = s.player.now;
      r.ondataavailable = (ev) => ev.data.size && chunks.push(ev.data);
      r.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const mime = (r.mimeType || "audio/webm").split(";")[0];
        const file = new File([new Blob(chunks, { type: mime })], `Voiceover ${new Date().toLocaleTimeString()}.${mime.includes("mp4") ? "m4a" : "webm"}`, { type: mime.includes("mp4") ? "audio/mp4" : "audio/webm" });
        s.uploads.add([file], { source: "voice", then: (m) => e.addMedia(m, { kind: "voice", at }) });
        toast("Saving your voiceover…");
      };
      r.start(500); s.player.play();
      setRec({ r, at, started: Date.now() });
    } catch { toast.error("Aurora AI needs your microphone to record. Allow it in your browser and try again."); }
  };
  const stopRec = () => { rec?.r.stop(); s.player.pause(); setRec(null); setSecs(0); };
  const speak = async () => {
    if (s.setup.limits.ai_level < 1) { s.needPlan("Text to speech comes with Aurora AI Lite and up.", "lite"); return; }
    setSpeaking(true);
    try { const r = await tts({ project: s.projectId, text, voice }); s.media.add(r.media); e.addMedia(s.media.info(r.media.id)!, { kind: "voice", at: s.player.now }); setText(""); toast.success("Voice added at the playhead."); }
    catch (err) { handleError(s, err); } finally { setSpeaking(false); }
  };
  const ttsTool = s.setup.tools.find((t) => t.id === "tts");
  const r = selected.length === 1 ? e.find(selected[0]) : null;
  const c = r?.item.type === "clip" ? (r.item as ClipItem) : null;
  const m = c ? s.media.info(c.mediaId) : undefined;
  const hasSound = c && m && m.kind !== "image" && m.has_audio !== false;
  const live = (f: (i: ClipItem) => void) => c && e.liveUpdate(c.id, (i) => { if (i.type === "clip") f(i); });
  const set = (f: (i: ClipItem) => void) => c && e.update(c.id, (i) => { if (i.type === "clip") f(i); });
  const done = () => e.commit();
  const local = c ? s.player.now - c.start : 0;
  const vol = c ? keyed(c.keys.volume, local, c.audio.volume) : 1;
  const volKeyed = c ? (c.keys.volume?.some((k) => Math.abs(k.t - local) < 0.03) ? true : c.keys.volume?.length ? false : null) : null;

  return (
    <div>
      <input ref={pick} type="file" accept="audio/*,.mp3,.wav,.m4a" multiple hidden onChange={(ev) => { const f = [...(ev.target.files ?? [])].map(typed); ev.target.value = ""; s.uploads.add(f, { then: (mm) => e.addMedia(mm, { kind: "audio", at: s.player.now }) }); }} />
      <Section title="Music">
        <Btn className="w-full" onClick={() => pick.current?.click()}><Upload className="h-3.5 w-3.5" />Upload music (MP3, WAV, M4A)</Btn>
        <p className="text-[10px] text-white/45">It goes on the Music track at the playhead. Aurora AI has no built-in music library or Music Studio projects to import yet.</p>
      </Section>
      <Section title="Voiceover">
        {rec ? <Btn tone="danger" className="w-full" onClick={stopRec}><Square className="h-3.5 w-3.5" />Stop recording · {secs.toFixed(1)} s</Btn>
          : <Btn className="w-full" onClick={() => void startRec()}><Mic className="h-3.5 w-3.5" />Record with the microphone (plays along)</Btn>}
        {s.setup.keys.voice && ttsTool && (
          <>
            <textarea value={text} onChange={(ev) => setText(ev.target.value)} rows={3} maxLength={ttsTool.max_units * 500} placeholder="Type what Aurora should say…" className="w-full rounded-xl border border-white/10 bg-white/5 p-2 text-xs text-white outline-none placeholder:text-white/35" />
            <Select label="Voice" value={voice} options={s.setup.voices.map((v) => ({ v, label: v }))} onChange={setVoice} />
            <Btn className="w-full" disabled={!text.trim() || speaking} onClick={() => void speak()}>{speaking ? "Making the voice…" : `Text to speech · ${ttsTool.credits * Math.max(1, Math.ceil(text.length / 500))} credits`}</Btn>
          </>
        )}
      </Section>
      <Section title="Markers">
        <div className="flex gap-1.5">
          <Btn className="flex-1" onClick={() => e.addMarker("", s.player.now)}><Flag className="h-3.5 w-3.5" />Marker at the playhead (M)</Btn>
          <Btn className="flex-1" onClick={() => e.addMarker("beat", s.player.now)} title="Tap on each beat while it plays">Tap beat</Btn>
        </div>
        <p className="text-[10px] text-white/45">Clips snap to markers. Double-click a marker to remove it.</p>
      </Section>
      <Section title="Selected clip's sound">
        {!hasSound ? <Empty><Music className="mx-auto mb-1 h-4 w-4" />Select a clip with sound to change its volume, fades, pitch and tone.</Empty> : (
          <>
            <Slider label="Volume" value={vol} min={0} max={2} fmt={(v) => `${Math.round(v * 100)}%`} keyed={volKeyed}
              onKey={() => e.setKey(c!.id, "volume", vol, volKeyed !== true)}
              onLive={(v) => live((i) => { const keys = i.keys.volume; if (keys?.length) { const k = keys.find((q) => Math.abs(q.t - local) < 0.03); if (k) k.v = v; else { keys.push({ t: local, v, e: "inOut" }); keys.sort((a, b) => a.t - b.t); } } else i.audio.volume = v; })} onDone={done} />
            <Slider label="Fade in" value={c!.audio.fadeIn} min={0} max={Math.min(10, c!.dur)} fmt={(v) => `${v.toFixed(1)} s`} onLive={(v) => live((i) => { i.audio.fadeIn = v; })} onDone={done} />
            <Slider label="Fade out" value={c!.audio.fadeOut} min={0} max={Math.min(10, c!.dur)} fmt={(v) => `${v.toFixed(1)} s`} onLive={(v) => live((i) => { i.audio.fadeOut = v; })} onDone={done} />
            <Slider label="Pitch" value={c!.audio.pitch} min={-12} max={12} step={1} fmt={(v) => `${v > 0 ? "+" : ""}${v} semitones`} onLive={(v) => live((i) => { i.audio.pitch = v; })} onDone={done} />
            <Slider label="Bass" value={c!.audio.bass} min={-12} max={12} step={1} fmt={(v) => `${v} dB`} onLive={(v) => live((i) => { i.audio.bass = v; })} onDone={done} />
            <Slider label="Treble" value={c!.audio.treble} min={-12} max={12} step={1} fmt={(v) => `${v} dB`} onLive={(v) => live((i) => { i.audio.treble = v; })} onDone={done} />
            <Toggle label="Reduce noise" on={c!.audio.denoise} onChange={(v) => set((i) => { i.audio.denoise = v; })} />
            <Toggle label="Enhance voice" on={c!.audio.enhance} onChange={(v) => set((i) => { i.audio.enhance = v; })} />
            <Toggle label="Lower under voiceover (ducking)" on={c!.audio.duck} onChange={(v) => set((i) => { i.audio.duck = v; })} />
            <Toggle label="Keep pitch when speed changes" on={c!.audio.keepPitch} onChange={(v) => set((i) => { i.audio.keepPitch = v; })} />
            <Btn className="w-full" onClick={() => set((i) => { i.audio.volume = i.audio.volume > 0 ? 0 : 1; delete i.keys.volume; })}>{c!.audio.volume > 0 ? "Mute this clip" : "Unmute this clip"}</Btn>
          </>
        )}
      </Section>
    </div>
  );
}
