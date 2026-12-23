/**
 * The studio for one project: loads it, makes the audio engine, keeps the mixer in step with every edit, saves on its own
 * (a second and a half after the last change), records from the microphone and exports. The panels read and change the
 * project through the editor context.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { AlertTriangle, Loader2 } from "lucide-react";
import { Store } from "./store";
import { Engine } from "./engine";
import { addAudioClip } from "./actions";
import { Conflict, getProject, saveProject, signAudio, uploadRecording, UpgradeNeeded, SignInNeeded } from "./api";
import { decode } from "./engine/buffers";
import { MicError } from "./engine/recorder";
import { EdContext, type Ed, type RecState, type Tab } from "./ui/context";
import TopBar from "./ui/TopBar";
import Arrange from "./ui/Arrange";
import BottomPanel from "./ui/BottomPanel";
import { useKeys } from "./ui/useKeys";
import type { State } from "./store";
import type { Clip } from "./types";
import { fileName } from "./engine/wav";

type SaveState = "saved" | "unsaved" | "saving" | "error" | "conflict";

export default function Editor({ id, onLocked, onSignIn, onPlans }: { id: string; onLocked: () => void; onSignIn: () => void; onPlans: () => void }) {
  const nav = useNavigate();
  const [loaded, setLoaded] = useState<{ store: Store; engine: Engine; version: number } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  // load the project and make the engine
  useEffect(() => {
    let gone = false; let engine: Engine | null = null;
    (async () => {
      try {
        const p = await getProject(id);
        if (gone) return;
        const store = new Store({ name: p.name, bpm: p.bpm, key_root: p.key_root, scale: p.scale, time_sig: p.time_sig, doc: p.doc, lyrics: p.lyrics ?? "" });
        engine = new Engine(() => ({ doc: store.state.doc, bpm: store.state.bpm, timeSig: store.state.time_sig }));
        engine.buffers.setUrls(p.urls);
        const refs = p.doc.clips.filter((c) => c.kind === "audio" && c.audio).map((c) => c.audio!.ref);
        void engine.buffers.loadAll([...new Set(refs)]);
        setLoaded({ store, engine, version: p.version });
      } catch (e) {
        if (gone) return;
        if (e instanceof UpgradeNeeded) onLocked();
        else if (e instanceof SignInNeeded) onSignIn();
        else setProblem(e instanceof Error ? e.message : "This project couldn't be opened.");
      }
    })();
    return () => { gone = true; engine?.dispose(); };
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (problem) return (
    <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center text-zinc-300">
      <AlertTriangle className="h-8 w-8 text-amber-300" /><p className="max-w-sm text-sm">{problem}</p>
      <div className="flex gap-2"><button onClick={() => location.reload()} className="rounded-md bg-white/10 px-3 py-1.5 text-sm">Try again</button>
        <button onClick={() => nav("/studio")} className="rounded-md bg-cyan-500/80 px-3 py-1.5 text-sm font-semibold text-black">My projects</button></div>
    </div>
  );
  if (!loaded) return <div className="flex h-full items-center justify-center gap-2 text-sm text-zinc-400"><Loader2 className="h-4 w-4 animate-spin" />Opening your project…</div>;
  return <Loaded id={id} {...loaded} onLocked={onLocked} onSignIn={onSignIn} onPlans={onPlans} />;
}

function Loaded({ id, store, engine, version: firstVersion, onLocked, onSignIn, onPlans }: { id: string; store: Store; engine: Engine; version: number; onLocked: () => void; onSignIn: () => void; onPlans: () => void }) {
  const [sel, setSel] = useState<{ track: string | null; clip: string | null }>(() => ({ track: store.state.doc.tracks[0]?.id ?? null, clip: null }));
  const [tab, setTab] = useState<Tab>("piano");
  const [zoom, setZoom] = useState(28);
  const [rec, setRec] = useState<RecState | null>(null);
  const [saving, setSaving] = useState(false);
  const [save, setSave] = useState<SaveState>("saved");
  const [saveErr, setSaveErr] = useState("");
  const clipboard = useRef<Clip | null>(null);
  const version = useRef(firstVersion);
  const savedRev = useRef(store.revision);
  const inFlight = useRef<Promise<boolean> | null>(null);
  const timer = useRef<number | null>(null);

  // the mixer follows every change (volume, EQ, mute, new tracks) at once
  useEffect(() => store.subscribe(() => engine.mixer.sync(store.state.doc.tracks, store.state.doc.master.volume)), [store, engine]);

  // ---------------------------------------------------------------- saving
  const doSave = useCallback(async (force = false): Promise<boolean> => {
    if (inFlight.current) { await inFlight.current; if (!force && store.revision === savedRev.current) return true; }
    const rev = store.revision;
    if (!force && rev === savedRev.current) { setSave("saved"); return true; }
    const s = store.state;
    setSave("saving");
    const p = (async () => {
      try {
        const r = await saveProject(id, force === true ? null : version.current, { name: s.name, bpm: s.bpm, key_root: s.key_root, scale: s.scale, time_sig: s.time_sig, doc: s.doc, lyrics: s.lyrics });
        version.current = r.version; savedRev.current = rev;
        setSave(store.revision === rev ? "saved" : "unsaved"); setSaveErr("");
        return true;
      } catch (e) {
        if (e instanceof Conflict) { setSave("conflict"); return false; }
        if (e instanceof UpgradeNeeded) { onLocked(); return false; }
        if (e instanceof SignInNeeded) { onSignIn(); return false; }
        setSave("error"); setSaveErr(e instanceof Error ? e.message : "Couldn't save.");
        return false;
      } finally { inFlight.current = null; }
    })();
    inFlight.current = p;
    return p;
  }, [id, store, onLocked, onSignIn]);

  useEffect(() => store.subscribe(() => {
    if (store.revision === savedRev.current) return;
    setSave((x) => x === "conflict" ? x : "unsaved");
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => { void doSave().then((ok) => { if (!ok) return; if (store.revision !== savedRev.current) timer.current = window.setTimeout(() => void doSave(), 1500); }); }, 1500);
  }), [store, doSave]);
  // retry a failed save every 15 seconds
  useEffect(() => {
    if (save !== "error") return;
    const t = window.setTimeout(() => void doSave(), 15000);
    return () => window.clearTimeout(t);
  }, [save, doSave]);
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (store.revision !== savedRev.current || inFlight.current) { e.preventDefault(); e.returnValue = ""; } };
    addEventListener("beforeunload", warn);
    return () => removeEventListener("beforeunload", warn);
  }, [store]);

  const flushSave = useCallback(async () => { if (timer.current) window.clearTimeout(timer.current); return doSave(); }, [doSave]);
  const keepMine = () => void doSave(true);
  const loadTheirs = async () => {
    try {
      const p = await getProject(id);
      engine.transport.stop(0);
      engine.buffers.setUrls(p.urls);
      store.reset({ name: p.name, bpm: p.bpm, key_root: p.key_root, scale: p.scale, time_sig: p.time_sig, doc: p.doc, lyrics: p.lyrics ?? "" });
      version.current = p.version; savedRev.current = store.revision; setSave("saved");
      void engine.buffers.loadAll(p.doc.clips.filter((c) => c.audio).map((c) => c.audio!.ref));
    } catch (e) { toast.error(e instanceof Error ? e.message : "Couldn't load the newer version."); }
  };

  const addUrls = useCallback(async (recRefs: string[], gen: string[]) => {
    const urls = await signAudio(id, recRefs, gen);
    engine.buffers.setUrls(urls);
  }, [id, engine]);

  // ---------------------------------------------------------------- recording
  const recRef = useRef<RecState | null>(null);
  recRef.current = rec;
  const toggleRecord = useCallback(async () => {
    const t = engine.transport, r = engine.recorder;
    if (recRef.current) {
      // stop: the take becomes a clip on the armed track once it is saved
      const cur = recRef.current; setRec(null);
      const blob = await r.stop();
      t.open = false; t.pause(); r.close();
      if (!blob.size) { toast.error("Nothing was recorded."); return; }
      setSaving(true);
      try {
        const buffer = await decode(engine.ctx, await blob.arrayBuffer());
        const path = await uploadRecording(id, blob);
        engine.buffers.put(path, buffer);
        // the browser starts recording a moment after the audio starts; this lines the take up with the beat
        const lag = Math.min(0.3, (engine.ctx.baseLatency || 0) + ((engine.ctx as AudioContext & { outputLatency?: number }).outputLatency || 0));
        const clipId = addAudioClip(store, cur.track, cur.start, "rec", path, buffer.duration, "Take");
        if (lag > 0.001) store.doc((d) => ({ ...d, clips: d.clips.map((c) => c.id === clipId && c.audio ? { ...c, audio: { ...c.audio, offset: lag } } : c) }));
        setSel({ track: cur.track, clip: clipId });
        toast.success("Recording added.");
      } catch (e) {
        const url = URL.createObjectURL(blob);
        toast.error(e instanceof Error && !(e instanceof DOMException) ? e.message : "The recording couldn't be read.", {
          duration: 20000, action: { label: "Download take", onClick: () => { const a = document.createElement("a"); a.href = url; a.download = fileName(`${store.state.name} take`, blob.type.includes("mp4") ? "m4a" : "webm"); a.click(); } },
        });
      } finally { setSaving(false); }
      return;
    }
    const armed = store.state.doc.tracks.find((x) => x.arm);
    if (!armed) { toast("Arm a track first: tap its red dot, then press record."); return; }
    try {
      engine.unlock();
      await r.open();
      const start = t.position();
      t.open = true;
      await t.play(start);
      r.start();
      setRec({ track: armed.id, start });
    } catch (e) {
      t.open = false; r.close();
      toast.error(e instanceof MicError ? e.message : "Recording couldn't start.");
    }
  }, [engine, id, store]);

  // keep the live waveform of the take (read by the recording lane on the timeline)
  const recPeaks = useRef<number[]>([]);
  useEffect(() => {
    if (!rec) return;
    recPeaks.current = [];
    const buf = new Float32Array(engine.recorder.analyser.fftSize);
    const iv = window.setInterval(() => {
      engine.recorder.analyser.getFloatTimeDomainData(buf);
      let m = 0; for (let i = 0; i < buf.length; i++) m = Math.max(m, Math.abs(buf[i]));
      if (recPeaks.current.length < 72000) recPeaks.current.push(m);
    }, 50);
    return () => window.clearInterval(iv);
  }, [rec, engine]);

  useEffect(() => { engine.transport.onEnded = () => {}; return () => { engine.transport.onEnded = null; }; }, [engine]);

  const ed: Ed = useMemo(() => ({
    store, engine, projectId: id, sel, select: (track, clip = null) => setSel({ track, clip }), tab, setTab, zoom, setZoom,
    rec, recPeaks, saving, toggleRecord: () => void toggleRecord(), clipboard, addUrls, flushSave, openPlans: onPlans,
  }), [store, engine, id, sel, tab, zoom, rec, saving, toggleRecord, addUrls, flushSave, onPlans]);

  useKeys(ed);

  return (
    <EdContext.Provider value={ed}>
      <div className="flex h-full min-h-0 flex-col" onPointerDown={() => engine.unlock()}>
        <TopBar save={save} saveErr={saveErr} onSaveNow={() => void flushSave()} />
        {save === "conflict" && (
          <div role="alert" className="flex flex-wrap items-center gap-2 border-b border-amber-400/30 bg-amber-500/10 px-3 py-1.5 text-xs text-amber-100">
            <AlertTriangle className="h-3.5 w-3.5" />This project was saved on another tab or device since you opened it. Your changes here aren't saved yet.
            <button onClick={keepMine} className="rounded bg-amber-400/80 px-2 py-0.5 font-semibold text-black">Keep my version</button>
            <button onClick={() => void loadTheirs()} className="rounded bg-white/10 px-2 py-0.5">Load the other version</button>
          </div>
        )}
        <div className="min-h-0 flex-1"><Arrange /></div>
        <BottomPanel />
      </div>
    </EdContext.Provider>
  );
}

export type { State };
