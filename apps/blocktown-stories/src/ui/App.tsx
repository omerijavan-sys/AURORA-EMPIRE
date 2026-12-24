import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { EXAMPLE_SCRIPT, POSTER_SCRIPT } from '../../shared/example';
import { formatOf, nextIdea, type Idea } from '../../shared/ideas';
import { addEpisode, briefFor, editEpisode, ideaCounts, newSeries, pickDistrict, scriptOf, singleBrief, titleOf, withoutLast, type Series } from '../../shared/series';
import { splitWords } from '../../shared/text';
import { LOCATIONS } from '../../shared/types';
import { VOICES, voiceOf, type VoiceId } from '../../shared/voices';
import { health, writeEpisode, writeScript } from '../api';
import { CAPTION_STYLES, type CaptionStyle } from '../engine/overlay';
import { NoEncoder, Stopped, fileName, startExport } from '../export';
import { filmLive } from '../export/live';
import { Player, VoiceError, type Prepared, type ShotReport, type Step } from '../player';
import { loadDraft, loadHistory, loadSeries, onStorageTrouble, read, saveDraft, saveHistory, saveSeries, write } from '../store';
import { ExportBar, type Exporting, type Finished } from './ExportBar';
import { SeriesPage } from './SeriesPage';

const STEPS: Array<[Step, string]> = [['writing', 'Writing'], ['directing', 'Directing'], ['voice', 'Voice'], ['rendering', 'Rendering']];
type Mode = 'new' | 'next' | 'single' | 'paste';
const MODES: Array<[Mode, string]> = [['new', 'New Series'], ['next', 'Next Episode'], ['single', 'One-off Viral'], ['paste', 'Paste script']];
type Busy = null | 'script' | 'preview' | 'video';
/** Which part of which series the script on screen is. */
interface Owner { seriesId: string; part: number }

/** Finished videos kept for download. Older ones are let go, so memory does not fill up. */
const KEEP = 3;
const phone = matchMedia('(pointer: coarse)').matches;

export default function App() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const player = useRef<Player | null>(null);
  const ready = useRef<{ key: string; prepared: Prepared } | null>(null);
  const cancelled = useRef(false);
  const lock = useRef(false);
  const saved = useMemo(loadDraft, []);
  const [view, setView] = useState<'create' | 'series'>('create');
  const [list, setList] = useState<Series[]>(loadSeries);
  const [active, setActive] = useState<string | null>(() => saved?.seriesId ?? list.at(-1)?.id ?? null);
  const [mode, setMode] = useState<Mode>(() => MODES.find(([m]) => m === saved?.mode)?.[0] ?? (list.length ? 'next' : 'new'));
  const [idea, setIdea] = useState(saved?.idea ?? '');
  const history = useRef<Idea[]>(loadHistory());
  const shown = useRef<Idea[]>([]);
  const suggest = useCallback(() => {
    const next = nextIdea([...history.current, ...shown.current]);
    shown.current = [...shown.current, next].slice(-10);
    return next;
  }, []);
  const [suggestion, setSuggestion] = useState<Idea>(suggest);
  const [script, setScript] = useState(saved?.script ?? '');
  const [title, setTitle] = useState(saved?.title ?? '');
  const [owner, setOwner] = useState<Owner | null>(saved?.seriesId && saved.part ? { seriesId: saved.seriesId, part: saved.part } : null);
  // The idea the current one-off script was written from, if it was written here.
  const writtenFrom = useRef<string | null>(null);
  const [speed, setSpeed] = useState(1);
  const [voice, setVoice] = useState<VoiceId>(() => voiceOf(read('blocktown-voice')).id);
  const [music, setMusic] = useState(() => read('blocktown-music') !== 'off');
  const [shots, setShots] = useState<ShotReport | null>(null);
  const [caption, setCaption] = useState<CaptionStyle>('yellow');
  // Phones start on the lighter setting.
  const [width, setWidth] = useState<1080 | 720>(phone ? 720 : 1080);
  const [busy, setBusy] = useState<Busy>(null);
  const [step, setStep] = useState<Step | null>(null);
  const [done, setDone] = useState<Step[]>([]);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<{ text: string; voice?: boolean; retry?: () => void } | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [notice, setNotice] = useState('');
  const [groqReady, setGroqReady] = useState(true);
  const [exporting, setExporting] = useState<Exporting | null>(null);
  const cancelExport = useRef<(() => void) | null>(null);
  const [finished, setFinished] = useState<Finished[]>([]);
  const [toast, setToast] = useState<Finished | null>(null);

  // What the writer works from; state updates arrive too late inside one task.
  const live = useRef(list);
  const store = useCallback((next: Series[]) => { live.current = next; setList(next); saveSeries(next); }, []);

  useEffect(() => {
    onStorageTrouble(setNotice);
    health().then((h) => setGroqReady(h.groq)).catch((e) => setError({ text: e.message }));
  }, []);

  useEffect(() => {
    let alive = true;
    document.fonts.load('900 100px Nunito').catch(() => undefined).then(() => {
      if (!alive) return;
      try {
        player.current = new Player(canvas.current!);
        player.current.showPoster(POSTER_SCRIPT);
      } catch {
        setError({ text: '3D graphics (WebGL) is not available in this browser.' });
      }
    });
    return () => {
      alive = false;
      player.current?.dispose();
      player.current = null;
      ready.current = null;
    };
  }, []);

  useEffect(() => player.current?.setCaptionStyle(caption), [caption]);

  // Whatever is typed survives a refresh, a crash or a closed tab.
  useEffect(() => {
    const save = () => {
      saveDraft({ mode, idea, script, title, seriesId: owner?.seriesId ?? active, part: owner?.part ?? null });
      if (!owner) return;
      const s = live.current.find((x) => x.id === owner.seriesId);
      const e = s?.episodes.find((x) => x.part === owner.part);
      if (s && e && script.trim() && e.script !== script) store(live.current.map((x) => (x.id === s.id ? editEpisode(s, owner.part, script) : x)));
    };
    const timer = setTimeout(save, 400);
    addEventListener('pagehide', save);
    return () => { clearTimeout(timer); removeEventListener('pagehide', save); };
  }, [mode, idea, script, title, owner, active, store]);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 9000);
    return () => clearTimeout(timer);
  }, [toast]);

  const words = splitWords(script).length;
  const series = list.find((s) => s.id === active) ?? list.at(-1) ?? null;
  const go = (s: Step) => {
    setStep((previous) => {
      if (previous && previous !== s) setDone((d) => [...new Set([...d, previous])]);
      return s;
    });
  };

  /** Runs one thing at a time. A second click while it runs does nothing. */
  async function task(kind: Exclude<Busy, null>, work: () => Promise<void>, retry?: () => void) {
    if (lock.current) return;
    lock.current = true;
    cancelled.current = false;
    setBusy(kind);
    setError(null);
    setStep(null);
    setDone([]);
    setProgress(0);
    try {
      await work();
    } catch (e) {
      console.error(e);
      setError({ text: (e as Error).message, voice: e instanceof VoiceError, retry });
    } finally {
      setStep(null);
      setBusy(null);
      lock.current = false;
    }
  }

  const remember = (used: Idea) => {
    history.current = [...history.current, used].slice(-60);
    saveHistory(history.current);
    setSuggestion(suggest());
  };
  /** The idea in the box, or ours when it is empty. */
  const premise = (): { idea: Idea; counts: boolean; own: boolean } => {
    const own = idea.trim().replace(/^in (this|a|my) town,?\s*/i, '');
    return own ? { idea: { id: 'own', format: 'own', premise: own }, counts: ideaCounts(own), own: true } : { idea: suggestion, counts: !!formatOf(suggestion.format)?.counts, own: false };
  };

  interface Written { script: string; owner: Owner | null }
  const show = (text: string, name: string, belongs: Owner | null): Written => {
    setScript(text);
    setTitle(name);
    setOwner(belongs);
    return { script: text, owner: belongs };
  };

  async function writePart(what: 'new' | 'next' | 'again', id?: string): Promise<Written> {
    go('writing');
    let base: Series | undefined;
    let from: ReturnType<typeof premise> | null = null;
    if (what === 'new') {
      from = premise();
      base = newSeries(from.idea.premise, from.idea.format, from.counts, crypto.randomUUID?.() ?? String(Date.now()), history.current.length + live.current.length);
    } else {
      base = live.current.find((s) => s.id === (id ?? series?.id));
      if (!base) throw new Error('Start a new series first.');
      if (what === 'again') base = withoutLast(base);
    }
    const brief = briefFor(base, pickDistrict(base.episodes.map((e) => e.district)));
    const { draft } = await writeEpisode(brief);
    const next = addEpisode(base, draft, brief, Date.now());
    const others = live.current.filter((s) => s.id !== next.id);
    store([...others, next]);
    if (from) { remember(from.idea); setIdea(''); }
    setActive(next.id);
    setMode('next');
    const e = next.episodes.at(-1)!;
    return show(e.script, e.title, { seriesId: next.id, part: e.part });
  }

  async function writeSingle(): Promise<Written> {
    go('writing');
    const from = premise();
    let text: string, name: string;
    try {
      const brief = singleBrief(from.idea.premise, from.counts, LOCATIONS[history.current.length % LOCATIONS.length], 'Leo');
      const { draft } = await writeEpisode(brief);
      [text, name] = [scriptOf(draft), titleOf(draft, null)];
    } catch (e) {
      if (/rate limit|API key|not set|too long/i.test((e as Error).message)) throw e;
      text = (await writeScript(from.idea.premise)).script;
      name = titleOf({ title: from.idea.premise.split(' ').slice(0, 7).join(' '), emoji: '' }, null);
    }
    remember(from.idea);
    writtenFrom.current = idea.trim();
    return show(text, name, null);
  }

  const writeNow = () => (mode === 'new' ? writePart('new') : mode === 'next' ? writePart('next') : writeSingle());
  const onWrite = (what?: 'again') => void task('script', async () => { await (what ? writePart(what) : writeNow()); setDone(['writing']); }, () => onWrite(what));

  /** Writes (if needed), directs and voices the current script. */
  async function prepare(silent: boolean): Promise<{ p: Player; prepared: Prepared; name: string }> {
    const p = player.current;
    if (!p) throw new Error('The 3D stage is still loading.');
    p.unlockAudio();
    let text = script.trim(), belongs = owner;
    // A new idea means a new story, not the last one again.
    const stale = mode === 'single' && writtenFrom.current !== null && idea.trim() !== '' && writtenFrom.current !== idea.trim();
    if (!text || stale || (mode === 'new' && idea.trim())) {
      if (mode === 'paste') throw new Error('Paste your script first.');
      const res = await writeNow();
      [text, belongs] = [res.script.trim(), res.owner];
    }
    const of = belongs && live.current.find((s) => s.id === belongs!.seriesId);
    const episode = of ? of.episodes.find((e) => e.part === belongs!.part) : undefined;
    const key = [speed, voice, music, silent, belongs?.seriesId, belongs?.part, text].join('|');
    if (ready.current?.key !== key) {
      setWarnings([]);
      const prepared = await p.prepare({ script: text, speed, voice, music, silent, episode: of && episode ? { series: of, episode: { ...episode, script: text } } : undefined }, go);
      ready.current = { key, prepared };
      setShots(prepared.shots);
      setWarnings(prepared.warnings);
      if (of && episode) {
        const thumb = p.thumbnail();
        store(live.current.map((s) => (s.id !== of.id ? s : { ...s, episodes: s.episodes.map((e) => (e.part === episode.part ? { ...e, thumb } : e)) })));
      }
    }
    p.setCaptionStyle(caption);
    const { prepared } = ready.current;
    // Try the services again next time if one was down.
    if (prepared.warnings.length) ready.current = null;
    return { p, prepared, name: episode?.title ?? (stale || !title ? titleOf({ title: prepared.title, emoji: '' }, null) : title) };
  }

  const onPreview = (silent = false) => void task('preview', async () => {
    const { p } = await prepare(silent);
    if (cancelled.current) return;
    go('rendering');
    await p.preview(setProgress);
  }, () => onPreview(silent));

  const onGenerateVideo = (silent = false) => {
    if (exporting) return;
    void task('video', async () => {
      const { prepared, name } = await prepare(silent);
      if (cancelled.current) return;
      go('rendering');
      // Runs by itself from here on; the rest of the app stays free.
      void runExport(prepared, name);
      setDone(['writing', 'directing', 'voice']);
    }, () => onGenerateVideo(silent));
  };

  async function runExport({ story, audio }: Prepared, name: string) {
    // Phones hand the file to the app in one piece, so keep it small there.
    const bitrate = (phone ? 5_000_000 : 12_000_000) * (width === 720 ? 0.6 : 1);
    const start = { done: 0, total: Math.round(story.duration * 30), left: null };
    setExporting({ title: name, progress: start, hint: 'You can use other tabs and apps. The video goes on from the same frame.' });
    player.current?.stop();
    try {
      let blob: Blob, extension: string;
      try {
        const run = startExport({ story, captionStyle: caption, width, bitrate, sound: { channels: Array.from({ length: audio.numberOfChannels }, (_, c) => audio.getChannelData(c).slice()), sampleRate: audio.sampleRate } },
          (p) => setExporting((x) => x && { ...x, progress: p }));
        cancelExport.current = run.cancel;
        const file = await run.result;
        console.log(`EXPORT ${file.frames} frames, made in the ${file.where}, ${file.resumed} blocks redone`);
        ({ blob, extension } = file);
      } catch (e) {
        if (!(e instanceof NoEncoder)) throw e;
        let stop = false;
        cancelExport.current = () => { stop = true; };
        setExporting({ title: name, progress: start, hint: 'This browser has no video encoder, so the story is filmed in real time. Keep this page open; it pauses when you leave. A recent Chrome, Edge or Safari makes smoother videos.' });
        ({ blob, extension } = await filmLive(story, audio, caption, width, bitrate, player.current!.unlockAudio(), (d, total) => setExporting((x) => x && { ...x, progress: { done: d, total, left: (total - d) / 30 } }), () => stop));
      }
      const id = Date.now(), fname = fileName(name, width, extension);
      const file = new File([blob], fname, { type: blob.type });
      const item: Finished = { id, url: URL.createObjectURL(file), name: fname, size: file.size, title: name, file };
      setFinished((all) => {
        all.slice(KEEP - 1).forEach((old) => setTimeout(() => URL.revokeObjectURL(old.url), 1000));
        return [item, ...all].slice(0, KEEP);
      });
      setToast(item);
      setDone(['writing', 'directing', 'voice', 'rendering']);
    } catch (e) {
      if (!(e instanceof Stopped)) {
        console.error(e);
        setError({ text: `The export did not finish. ${(e as Error).message}`, retry: () => onGenerateVideo() });
      }
    } finally {
      cancelExport.current = null;
      setExporting(null);
    }
  }

  const onStop = () => {
    cancelled.current = true;
    player.current?.stop();
  };

  const openPart = (id: string, part: number) => {
    const e = live.current.find((s) => s.id === id)?.episodes.find((x) => x.part === part);
    if (!e) return;
    setActive(id);
    setMode('next');
    show(e.script, e.title, { seriesId: id, part });
    setView('create');
  };
  const onContinue = (id: string) => {
    setActive(id);
    setMode('next');
    setView('create');
    void task('script', async () => { await writePart('next', id); setDone(['writing']); }, () => onContinue(id));
  };
  const onDelete = (id: string) => {
    store(live.current.filter((s) => s.id !== id));
    if (owner?.seriesId === id) setOwner(null);
    if (active === id) setActive(null);
  };
  const changeMode = (m: Mode) => {
    setMode(m);
    if (m === 'paste' && owner) { setOwner(null); setTitle(''); }
  };

  const working = busy !== null;
  const last = series?.episodes.at(-1);
  const writing = busy === 'script' || step === 'writing';
  const writeLabel = writing ? 'Writing…' : mode === 'new' ? 'Write Part 1' : mode === 'next' ? `Write Part ${(series?.episodes.length ?? 0) + 1}` : script ? 'Regenerate Script' : 'Generate Script';

  return (
    <div className="app">
      <aside className="panel">
        <header>
          <h1>BlockTown <span>Stories</span></h1>
          <p>Blocky story series, one 9:16 video at a time.</p>
        </header>

        <nav className="tabs" aria-label="Pages">
          <button aria-current={view === 'create'} onClick={() => setView('create')}>Create</button>
          <button aria-current={view === 'series'} onClick={() => setView('series')}>My Series{list.length > 0 && ` (${list.length})`}</button>
        </nav>

        {notice && <p className="notice warn" role="alert">{notice}</p>}

        {view === 'series' && <SeriesPage list={list} working={working} onContinue={onContinue} onOpen={openPart} onDelete={onDelete} onNew={() => { setMode('new'); setView('create'); }} />}

        {view === 'create' && (
          <>
            <div className="modes" role="group" aria-label="What to make">
              {MODES.map(([id, label]) => <button key={id} aria-pressed={mode === id} onClick={() => changeMode(id)} disabled={working || (id === 'next' && !series)}>{label}</button>)}
            </div>

            {!groqReady && <p className="notice warn">Script writing is not switched on yet. Paste your own script: the voice and video still work.</p>}

            {(mode === 'new' || mode === 'single') && (
              <>
                <label htmlFor="idea">{mode === 'new' ? 'The rule of your town' : 'Your idea'}</label>
                <textarea id="idea" rows={2} value={idea} maxLength={280} placeholder="Type your own, or leave it empty to use ours" onChange={(e) => setIdea(e.target.value)} disabled={working} />
                {!idea.trim() && (
                  <p className="idea"><span><b>{formatOf(suggestion.format)?.emoji} {formatOf(suggestion.format)?.label}</b>{suggestion.premise}</span><button onClick={() => setSuggestion(suggest())} disabled={working}>Another</button></p>
                )}
              </>
            )}

            {mode === 'next' && series && (
              <>
                {list.length > 1 && (
                  <select aria-label="Series" value={series.id} onChange={(e) => setActive(e.target.value)} disabled={working}>
                    {[...list].reverse().map((s) => <option key={s.id} value={s.id}>{s.title} · {s.episodes.length} {s.episodes.length === 1 ? 'part' : 'parts'}</option>)}
                  </select>
                )}
                {last && <p className="idea"><span><b>{series.title}: part {last.part} stopped here</b>{last.cliffhanger}</span></p>}
              </>
            )}

            {mode !== 'paste' && (
              <div className={mode === 'next' ? 'grid2' : ''}>
                <button className="secondary wide" onClick={() => onWrite()} disabled={working}>{writeLabel}</button>
                {mode === 'next' && last && <button onClick={() => onWrite('again')} disabled={working}>Rewrite Part {last.part}</button>}
              </div>
            )}

            <div className="row">
              <label htmlFor="script">{title && script ? title : 'Script'}</label>
              <span className="count">{words ? `${words} words · about ${Math.round(words / (2.5 * speed))}s` : ''}</span>
            </div>
            <textarea id="script" rows={10} value={script} maxLength={4000} onChange={(e) => setScript(e.target.value)} disabled={working}
              placeholder={mode === 'paste' ? 'Paste your own story here.' : 'Your script appears here. You can edit it before making the video.'} />
            {mode === 'paste' && !script && <button className="link" onClick={() => { writtenFrom.current = null; setScript(EXAMPLE_SCRIPT); }}>Use an example script</button>}

            <div className="grid2">
              <div>
                <label htmlFor="voice">Voice</label>
                <select id="voice" value={voice} disabled={working} onChange={(e) => { const id = voiceOf(e.target.value).id; setVoice(id); write('blocktown-voice', id); }}>
                  {VOICES.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
                </select>
              </div>
              <div>
                <label htmlFor="caption">Caption style</label>
                <select id="caption" value={caption} onChange={(e) => setCaption(e.target.value as CaptionStyle)}>
                  {Object.entries(CAPTION_STYLES).map(([id, s]) => <option key={id} value={id}>{s.label}</option>)}
                </select>
              </div>
              <div>
                <label htmlFor="speed">Voice speed <b>{speed.toFixed(2)}×</b></label>
                <input id="speed" type="range" min={0.8} max={1.3} step={0.05} value={speed} onChange={(e) => setSpeed(Number(e.target.value))} disabled={working} />
              </div>
              <div>
                <label htmlFor="quality">Export size</label>
                <select id="quality" value={width} onChange={(e) => setWidth(Number(e.target.value) as 1080 | 720)}>
                  <option value={1080}>1080 × 1920</option>
                  <option value={720}>720 × 1280 (fast)</option>
                </select>
              </div>
            </div>
            <label className="check"><input type="checkbox" checked={music} disabled={working} onChange={(e) => { setMusic(e.target.checked); write('blocktown-music', e.target.checked ? 'on' : 'off'); }} /> Quiet background music</label>

            <button className="primary" onClick={() => onGenerateVideo()} disabled={working || !!exporting}>{busy === 'video' ? 'Preparing…' : exporting ? 'Exporting…' : 'Generate Video'}</button>
            <div className="grid2">
              <button className="secondary" onClick={() => onPreview()} disabled={working}>{busy === 'preview' && step !== 'rendering' ? 'Preparing…' : 'Preview only'}</button>
              <button className="secondary" onClick={onStop} disabled={busy !== 'preview' && busy !== 'video'}>Stop</button>
            </div>

            <ol className="steps" aria-live="polite">
              {STEPS.map(([id, label]) => (
                <li key={id} className={step === id || (id === 'rendering' && exporting) ? 'active' : done.includes(id) ? 'done' : ''}>{label}</li>
              ))}
            </ol>
            {busy === 'preview' && step === 'rendering' && <div className="bar playing"><i style={{ width: `${progress * 100}%` }} /></div>}
          </>
        )}

        {error && (
          <div className="notice error" role="alert">
            <p>{error.voice ? `The voice did not work, even after several tries. ${error.text}` : error.text}</p>
            {error.retry && (
              <div className="grid2">
                <button onClick={error.retry} disabled={working}>Try again</button>
                {error.voice && <button onClick={() => onGenerateVideo(true)} disabled={working}>Make it without a voice</button>}
              </div>
            )}
          </div>
        )}
        {warnings.map((w) => <p key={w} className="notice warn">{w}</p>)}
        <ExportBar exporting={exporting} finished={finished} toast={toast} onCancel={() => cancelExport.current?.()} onCloseToast={() => setToast(null)} />
        {view === 'create' && shots && (
          <details className="shots">
            <summary>Shot list · {shots.lines.length} shots {shots.ok ? '· all checks pass' : '· check failed'}</summary>
            <ul>{shots.rules.map((x) => <li key={x.text} className={x.ok ? 'ok' : 'bad'}>{x.text}</li>)}</ul>
            <pre>{shots.lines.join('\n')}</pre>
          </details>
        )}
      </aside>

      <main className="preview">
        <div className="phone">
          <canvas ref={canvas} aria-label="Video preview" />
        </div>
      </main>
    </div>
  );
}
