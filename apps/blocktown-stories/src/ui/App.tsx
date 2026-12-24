import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { EXAMPLE_SCRIPT, POSTER_SCRIPT } from '../../shared/example';
import { formatOf, nextIdea, type Idea } from '../../shared/ideas';
import { checkPlay, isDialogue, passes, playFrom, playSeconds, textOf, type Play } from '../../shared/play';
import { addEpisode, briefFor, editEpisode, ideaCounts, newSeries, peopleOf, pickDistrict, singleBrief, singlePlay, titleOf, withoutLast, type Series } from '../../shared/series';
import { splitWords } from '../../shared/text';
import { LOCATIONS, freePlace } from '../../shared/types';
import { VOICES, voiceOf, type VoiceId } from '../../shared/voices';
import { currentAccount, refresh, report, toast as tell, useAccount, wantsPlan, type Ticket } from '../account';
import { health, writeEpisode } from '../api';
import { CAPTION_STYLES, WATERMARK, type CaptionStyle } from '../engine/overlay';
import { NoEncoder, Stopped, fileName, startExport } from '../export';
import { filmLive } from '../export/live';
import { Player, VoiceError, type Prepared, type ShotReport, type Step } from '../player';
import { loadDraft, loadHistory, loadSeries, onStorageTrouble, read, saveDraft, saveHistory, saveSeries, write } from '../store';
import { Badge } from './Badge';
import { ExportBar, type Exporting, type Finished } from './ExportBar';
import { CheckLog, LineEditor } from './LineEditor';
import { Upgrade } from './Plans';
import { SeriesPage } from './SeriesPage';

const STEPS: Array<[Step, string]> = [['writing', 'Writing'], ['directing', 'Directing'], ['voice', 'Voice'], ['rendering', 'Rendering']];
type Mode = 'new' | 'next' | 'single' | 'paste';
const MODES: Array<[Mode, string]> = [['new', 'New Series'], ['next', 'Next Episode'], ['single', 'One-off Viral'], ['paste', 'Paste script']];
type Busy = null | 'script' | 'preview' | 'video';
/** Which part of which series the script on screen is. */
interface Owner { seriesId: string; part: number }

/** The checker is not happy. The person may go on all the same. */
class Unchecked extends Error { constructor(message: string, readonly anyway: () => void) { super(message); } }

/** Finished videos kept for download. Older ones are let go, so memory does not fill up. */
const KEEP = 3;
const phone = matchMedia('(pointer: coarse)').matches;

/** What the upgrade window says. None of these is an error. */
const OFFERS = {
  limit: ['That was all for today', 'New videos come at midnight, Nairobi time. With a plan you can go on right now.'],
  stories: ['That was a lot of scripts today', 'New ones come at midnight, Nairobi time. With a plan you can go on right now.'],
  busy: ['Many people are making videos right now', 'Free videos have to wait. With a plan you go first.'],
  part: ['The story goes on with Creator', 'Part 1 is free. Part 2, 3, 4 and on, with everybody and everything that happened, come with a plan.'],
  place: ['This place comes with Creator', 'The suburb, the rich area, the classroom and the town hall come with a plan.'],
  size: ['1080p comes with Creator', 'Free videos are 720p with a small watermark. A plan makes them sharp and clean.'],
} as const;
type Offer = keyof typeof OFFERS;

export default function App() {
  const { account } = useAccount();
  const [offer, setOffer] = useState<Offer | null>(null);
  // Scripts whose voice is already paid for today: they may be heard and made again.
  const voiced = useRef(new Set<string>());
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
  // The dialogue, line by line. Without one, the script is plain text for one narrator.
  const [play, setPlayState] = useState<Play | null>(() => (saved?.seriesId && saved.part ? list.find((s) => s.id === saved.seriesId)?.episodes.find((e) => e.part === saved.part)?.play : saved?.play) ?? null);
  const setPlay = (next: Play | null) => { setPlayState(next); if (next) setScript(textOf(next.lines)); };
  const [owner, setOwner] = useState<Owner | null>(saved?.seriesId && saved.part ? { seriesId: saved.seriesId, part: saved.part } : null);
  // The idea the current one-off script was written from, if it was written here.
  const writtenFrom = useRef<string | null>(null);
  // The script somebody wants to film although the checker objects.
  const accepted = useRef('');
  const [speed, setSpeed] = useState(1);
  const [voice, setVoice] = useState<VoiceId>(() => voiceOf(read('blocktown-voice')).id);
  const [music, setMusic] = useState(() => read('blocktown-music') !== 'off');
  const [shots, setShots] = useState<ShotReport | null>(null);
  const [caption, setCaption] = useState<CaptionStyle>('yellow');
  // Phones start on the lighter setting.
  const [wish, setWidth] = useState<1080 | 720>(phone ? 720 : 1080);
  const width = account?.width === 1080 ? wish : 720;
  const place = <L extends (typeof LOCATIONS)[number]>(l: L) => (currentAccount()?.all_places ? l : freePlace(l));
  const [busy, setBusy] = useState<Busy>(null);
  const [step, setStep] = useState<Step | null>(null);
  const [done, setDone] = useState<Step[]>([]);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<{ text: string; voice?: boolean; anyway?: () => void; retry?: () => void } | null>(null);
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
        player.current.setWatermark(currentAccount()?.watermark ? WATERMARK : '');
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
  useEffect(() => player.current?.setWatermark(account?.watermark ? WATERMARK : ''), [account?.watermark]);

  // Whatever is typed survives a refresh, a crash or a closed tab.
  useEffect(() => {
    const save = () => {
      saveDraft({ mode, idea, script, title, seriesId: owner?.seriesId ?? active, part: owner?.part ?? null, ...(play && !owner ? { play } : {}) });
      if (!owner) return;
      const s = live.current.find((x) => x.id === owner.seriesId);
      const e = s?.episodes.find((x) => x.part === owner.part);
      if (s && e && script.trim() && (e.script !== script || (play && e.play !== play && JSON.stringify(e.play) !== JSON.stringify(play)))) store(live.current.map((x) => (x.id === s.id ? editEpisode(s, owner.part, script, play ?? undefined) : x)));
    };
    const timer = setTimeout(save, 400);
    addEventListener('pagehide', save);
    return () => { clearTimeout(timer); removeEventListener('pagehide', save); };
  }, [mode, idea, script, play, title, owner, active, store]);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 9000);
    return () => clearTimeout(timer);
  }, [toast]);

  const words = play ? play.lines.reduce((n, l) => n + splitWords(l.line).length, 0) : splitWords(script).length;
  const log = useMemo(() => (play ? checkPlay(play) : null), [play]);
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
      if (wantsPlan(e)) return setOffer(e.code === 'plan' ? 'part' : (e.code as Offer));
      console.error(e);
      setError(e instanceof Unchecked ? { text: e.message, anyway: e.anyway } : { text: (e as Error).message, voice: e instanceof VoiceError, retry });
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

  interface Written { script: string; play: Play | null; owner: Owner | null }
  const show = (text: string, name: string, belongs: Owner | null, lines: Play | null): Written => {
    setScript(text);
    setPlayState(lines);
    setTitle(name);
    setOwner(belongs);
    return { script: text, play: lines, owner: belongs };
  };

  async function writePart(what: 'new' | 'next' | 'again', id?: string): Promise<Written> {
    go('writing');
    let base: Series | undefined;
    let from: ReturnType<typeof premise> | null = null;
    if (what === 'new') {
      from = premise();
      base = newSeries(from.idea.premise, from.idea.format, from.counts, crypto.randomUUID?.() ?? String(Date.now()), history.current.length + live.current.length, from.idea.effect);
    } else {
      base = live.current.find((s) => s.id === (id ?? series?.id));
      if (!base) throw new Error('Start a new series first.');
      if (what === 'again') base = withoutLast(base);
    }
    const brief = briefFor(base, place(pickDistrict(base.episodes.map((e) => e.district))));
    const { draft } = await writeEpisode(brief);
    const next = addEpisode(base, draft, brief, Date.now());
    const others = live.current.filter((s) => s.id !== next.id);
    store([...others, next]);
    if (from) { remember(from.idea); setIdea(''); }
    setActive(next.id);
    setMode('next');
    const e = next.episodes.at(-1)!;
    return show(e.script, e.title, { seriesId: next.id, part: e.part }, e.play ?? null);
  }

  async function writeSingle(): Promise<Written> {
    go('writing');
    const from = premise();
    const brief = singleBrief(from.idea.premise, from.counts, place(LOCATIONS[history.current.length % LOCATIONS.length]), 'Leo', from.idea.effect);
    const { draft } = await writeEpisode(brief);
    remember(from.idea);
    writtenFrom.current = idea.trim();
    const lines = singlePlay(draft, brief.heroName, brief.counter);
    return show(textOf(lines.lines), titleOf(draft, null), null, lines);
  }

  /** Somebody's own story, retold by the characters. */
  async function retell(): Promise<Written> {
    go('writing');
    const brief = singleBrief(script.trim().split(/[.!?\n]/)[0].slice(0, 200), false, place(LOCATIONS[script.length % LOCATIONS.length]), 'Leo', null, script.trim());
    const { draft } = await writeEpisode(brief);
    const lines = singlePlay(draft, brief.heroName, brief.counter);
    return show(textOf(lines.lines), titleOf(draft, null), null, lines);
  }
  /** Everybody who can be given a line. */
  const known = () => peopleOf((owner && live.current.find((x) => x.id === owner.seriesId)) || newSeries('', '', false, '', 0));
  const asLines = () => { const lines = { ...playFrom(script, known(), play?.effect), ...(play?.counter ? { counter: play.counter } : {}) }; setPlay(lines); return lines; };

  const writeNow = () => (mode === 'new' ? writePart('new') : mode === 'next' ? writePart('next') : writeSingle());
  const onWrite = (what?: 'again') => (mode === 'next' && !what && !account?.series ? setOffer('part') : void task('script', async () => { await (what ? writePart(what) : writeNow()); setDone(['writing']); }, () => onWrite(what)));

  /** Writes (if needed), checks, directs and voices the current script. */
  async function prepare(silent: boolean, unchecked: (() => void) | null, forVideo: boolean, onTicket?: (t: Ticket) => void): Promise<{ p: Player; prepared: Prepared; name: string }> {
    const p = player.current;
    if (!p) throw new Error('The 3D stage is still loading.');
    p.unlockAudio();
    let text = script.trim(), belongs = owner, lines = play;
    // A new idea means a new story, not the last one again.
    const stale = mode === 'single' && writtenFrom.current !== null && idea.trim() !== '' && writtenFrom.current !== idea.trim();
    if (!text || stale || (mode === 'new' && idea.trim())) {
      if (mode === 'paste') throw new Error('Paste your script first.');
      const res = await writeNow();
      [text, belongs, lines] = [res.script.trim(), res.owner, res.play];
    }
    if (!lines && isDialogue(text)) lines = asLines();
    if (!unchecked) accepted.current = textOf(lines?.lines ?? []);
    if (lines && unchecked && accepted.current !== textOf(lines.lines) && !passes(checkPlay(lines))) throw new Unchecked('The script check found something to fix. Change the red lines, or go on as it is.', unchecked);
    const of = belongs && live.current.find((s) => s.id === belongs!.seriesId);
    const episode = of ? of.episodes.find((e) => e.part === belongs!.part) : undefined;
    // Listening costs a video. A look at the pictures, captions and timing does not.
    const said = lines ? textOf(lines.lines) : text, day = currentAccount()?.resets_at ?? '';
    const look = !forVideo && !currentAccount()?.admin && !voiced.current.has(day + said);
    const key = [day, look, speed, voice, music, silent, belongs?.seriesId, belongs?.part, text, lines && JSON.stringify(lines)].join('|');
    if (ready.current?.key !== key) {
      setWarnings([]);
      const prepared = await p.prepare({ script: text, play: lines ?? undefined, title, counter: episode?.start, speed, voice, music, silent, look,
        about: { title: episode?.title || title || (lines?.lines[0].line ?? text).slice(0, 80), ...(of && episode ? { series: of.id, part: episode.part } : {}) }, onTicket, episode: of && episode ? { series: of, episode: { ...episode, script: text } } : undefined }, go);
      ready.current = { key, prepared };
      if (prepared.ticket && !silent) voiced.current.add(day + said);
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

  const onPreview = (silent = false, anyway = false) => void task('preview', async () => {
    const { p, prepared } = await prepare(silent, anyway ? null : () => onPreview(silent, true), false);
    if (cancelled.current) return;
    if (!prepared.ticket) tell('This is a look without the voice. It does not count as a video.');
    go('rendering');
    await p.preview(setProgress);
  }, () => onPreview(silent));

  const onGenerateVideo = (silent = false, anyway = false) => {
    if (exporting) return;
    void task('video', async () => {
      let ticket = null as Ticket | null;
      const { prepared, name } = await prepare(silent, anyway ? null : () => onGenerateVideo(silent, true), true, (t) => { ticket = t; }).catch(async (e) => {
        // It was counted, and then something here went wrong.
        if (ticket && await report(ticket.id, false, `Getting ready: ${(e as Error).message}`)) tell('That was our fault. This video does not count.');
        throw e;
      });
      if (cancelled.current) return;
      go('rendering');
      // Runs by itself from here on; the rest of the app stays free.
      void runExport(prepared, name);
      setDone(['writing', 'directing', 'voice']);
    }, () => onGenerateVideo(silent));
  };

  async function runExport({ story, audio, ticket }: Prepared, name: string) {
    if (!ticket) throw new Error('Please press Generate Video again.');
    const watermark = currentAccount()?.watermark === false ? '' : WATERMARK;
    // Phones hand the file to the app in one piece, so keep it small there.
    const bitrate = (phone ? 5_000_000 : 12_000_000) * (width === 720 ? 0.6 : 1);
    const start = { done: 0, total: Math.round(story.duration * 30), left: null };
    setExporting({ title: name, progress: start, hint: 'You can use other tabs and apps. The video goes on from the same frame.' });
    player.current?.stop();
    try {
      let blob: Blob, extension: string;
      try {
        const run = startExport({ story, captionStyle: caption, watermark, width, bitrate, sound: { channels: Array.from({ length: audio.numberOfChannels }, (_, c) => audio.getChannelData(c).slice()), sampleRate: audio.sampleRate } },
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
        ({ blob, extension } = await filmLive(story, audio, caption, watermark, width, bitrate, player.current!.unlockAudio(), (d, total) => setExporting((x) => x && { ...x, progress: { done: d, total, left: (total - d) / 30 } }), () => stop));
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
      void report(ticket.id, true);
    } catch (e) {
      if (!(e instanceof Stopped)) {
        console.error(e);
        setError({ text: `The export did not finish. ${(e as Error).message}`, retry: () => onGenerateVideo() });
        if (await report(ticket.id, false, (e as Error).message)) { ready.current = null; tell('That was our fault. This video does not count.'); }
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
    show(e.script, e.title, { seriesId: id, part }, e.play ?? null);
    setView('create');
  };
  const onContinue = (id: string) => {
    if (!account?.series) return setOffer('part');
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
  const writeLabel = writing ? 'Writing…' : mode === 'new' ? 'Write Part 1' : mode === 'next' ? `Write Part ${(series?.episodes.length ?? 0) + 1}${account?.series ? '' : ' 🔒'}` : script ? 'Regenerate Script' : 'Generate Script';

  return (
    <div className="app">
      <aside className="panel">
        <header>
          <h1>BlockTown <span>Stories</span></h1>
          <Badge />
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
                <label htmlFor="idea">{mode === 'new' ? 'The rule of your town, with something we can see' : 'Your idea'}</label>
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
              <label htmlFor={play ? undefined : 'script'}>{title && script ? title : 'Script'}</label>
              <span className="count">{words ? `${words} words · about ${Math.round((play ? playSeconds(play.lines) : words / 2.5) / speed)}s` : ''}</span>
            </div>
            {play && log ? (
              <>
                <LineEditor play={play} disabled={working} allPlaces={!!account?.all_places} onChange={setPlay} onLocked={() => setOffer('place')} />
                <button className="link" onClick={() => setPlay(null)} disabled={working}>Edit as text</button>
                <CheckLog log={log} />
              </>
            ) : (
              <>
                <textarea id="script" rows={10} value={script} maxLength={4000} onChange={(e) => setScript(e.target.value)} disabled={working}
                  placeholder={mode === 'paste' ? 'Leo: That is my bike!\nMia: Prove it.\n\nWrite one line for each speaker, or paste a story and let the characters act it out.' : 'Your script appears here, line by line. You can edit it before making the video.'} />
                {script.trim() && (isDialogue(script)
                  ? <button className="secondary wide" onClick={asLines} disabled={working}>Check the lines</button>
                  : <><button className="secondary wide" onClick={() => void task('script', async () => { await retell(); setDone(['writing']); })} disabled={working || !groqReady}>{writing ? 'Writing…' : 'Turn it into dialogue'}</button><p className="small">Without dialogue, one narrator reads this text.</p></>)}
                {mode === 'paste' && !script && <button className="link" onClick={() => { writtenFrom.current = null; setScript(EXAMPLE_SCRIPT); }}>Use an example script</button>}
              </>
            )}

            <div className="grid2">
              <div>
                <label htmlFor="voice">Narrator voice</label>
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
                <select id="quality" value={width} onChange={(e) => { const w = Number(e.target.value) as 1080 | 720; if (w === 1080 && account?.width !== 1080) setOffer('size'); else setWidth(w); }}>
                  <option value={1080}>1080 × 1920{account?.width !== 1080 && ' 🔒'}</option>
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
            {error.anyway && <button onClick={error.anyway} disabled={working}>Make it anyway</button>}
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

      {offer && <Upgrade title={OFFERS[offer][0]} text={OFFERS[offer][1]} onClose={() => { setOffer(null); void refresh(); }} />}

      <main className="preview">
        <div className="phone">
          <canvas ref={canvas} aria-label="Video preview" />
        </div>
      </main>
    </div>
  );
}
