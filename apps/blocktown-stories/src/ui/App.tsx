import { useEffect, useRef, useState } from 'react';
import { EXAMPLE_SCRIPT, POSTER_SCRIPT } from '../../shared/example';
import { splitWords } from '../../shared/text';
import { VOICES, voiceOf, type VoiceId } from '../../shared/voices';
import { health, writeScript } from '../api';
import { CAPTION_STYLES, type CaptionStyle } from '../engine/overlay';
import { Player, type ShotReport, type Step } from '../player';

const STEPS: Array<[Step, string]> = [['writing', 'Writing'], ['directing', 'Directing'], ['voice', 'Voice'], ['rendering', 'Rendering']];
type Mode = 'idea' | 'paste';
type Busy = null | 'script' | 'preview' | 'video';

const formatTime = (s: number) => (s < 90 ? `${Math.max(5, Math.ceil(s / 5) * 5)} seconds` : `${Math.round(s / 60)} minutes`);

export default function App() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const player = useRef<Player | null>(null);
  const cache = useRef('');
  const cancelled = useRef(false);
  const [mode, setMode] = useState<Mode>('idea');
  const [idea, setIdea] = useState('');
  // The idea the current script was written from, if it was written here.
  const writtenFrom = useRef<string | null>(null);
  const [script, setScript] = useState('');
  const [speed, setSpeed] = useState(1);
  const [voice, setVoice] = useState<VoiceId>(() => voiceOf(localStorage.getItem('blocktown-voice')).id);
  const [shots, setShots] = useState<ShotReport | null>(null);
  const [left, setLeft] = useState('');
  const [caption, setCaption] = useState<CaptionStyle>('yellow');
  // Phones start on the lighter setting.
  const [scale, setScale] = useState(() => (matchMedia('(pointer: coarse)').matches ? 0.6667 : 1));
  const [busy, setBusy] = useState<Busy>(null);
  const [step, setStep] = useState<Step | null>(null);
  const [done, setDone] = useState<Step[]>([]);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');
  const [warnings, setWarnings] = useState<string[]>([]);
  const [video, setVideo] = useState<{ url: string; name: string; size: number } | null>(null);
  const [groqReady, setGroqReady] = useState(true);

  useEffect(() => {
    health().then((h) => setGroqReady(h.groq)).catch((e) => setError(e.message));
  }, []);

  // The stage is rebuilt when the render quality changes (it needs a new canvas).
  useEffect(() => {
    let live = true;
    let made: Player | null = null;
    document.fonts.load('900 100px Nunito').then(() => {
      if (!live) return;
      try {
        made = new Player(canvas.current!, scale);
        made.showPoster(POSTER_SCRIPT);
        player.current = made;
        cache.current = '';
      } catch {
        setError('3D graphics (WebGL) is not available in this browser.');
      }
    });
    return () => {
      live = false;
      made?.dispose();
      player.current = null;
    };
  }, [scale]);

  useEffect(() => player.current?.setCaptionStyle(caption), [caption]);
  useEffect(() => () => { if (video) URL.revokeObjectURL(video.url); }, [video]);

  const words = splitWords(script).length;
  const go = (s: Step) => {
    setStep((previous) => {
      if (previous && previous !== s) setDone((d) => [...d, previous]);
      return s;
    });
  };

  async function task(kind: Exclude<Busy, null>, work: () => Promise<void>) {
    cancelled.current = false;
    setBusy(kind);
    setError('');
    setStep(null);
    setDone([]);
    setProgress(0);
    try {
      await work();
    } catch (e) {
      setError((e as Error).message);
      setStep(null);
    }
    setBusy(null);
  }

  async function makeScript(): Promise<string> {
    if (!idea.trim()) throw new Error('Type an idea first.');
    go('writing');
    const res = await writeScript(idea);
    setScript(res.script);
    writtenFrom.current = idea.trim();
    return res.script;
  }

  const onGenerateScript = () => task('script', async () => {
    await makeScript();
    setDone(['writing']);
    setStep(null);
  });

  /** Writes (if needed), directs and voices the current script. */
  async function prepare(): Promise<Player> {
    const p = player.current;
    if (!p) throw new Error('The 3D stage is still loading.');
    p.unlockAudio();
    let text = script.trim();
    // A new idea means a new story, not the last one again.
    const stale = mode === 'idea' && writtenFrom.current !== null && idea.trim() !== '' && writtenFrom.current !== idea.trim();
    if (!text || stale) {
      if (mode === 'paste') throw new Error('Paste your script first.');
      text = (await makeScript()).trim();
    }
    const key = `${speed}|${voice}|${text}`;
    if (cache.current !== key) {
      setWarnings([]);
      const prepared = await p.prepare(text, speed, voice, go);
      setShots(prepared.shots);
      setWarnings(prepared.warnings);
      // Retry next time if a service was down.
      cache.current = prepared.warnings.length ? '' : key;
    }
    p.setCaptionStyle(caption);
    return p;
  }

  const onPreview = () => task('preview', async () => {
    const p = await prepare();
    if (cancelled.current) return;
    go('rendering');
    await p.preview(setProgress);
    setStep(null);
  });

  const onGenerateVideo = () => task('video', async () => {
    setVideo(null);
    const p = await prepare();
    if (cancelled.current) return;
    go('rendering');
    const began = performance.now();
    setLeft('');
    const recording = await p.record((done) => {
      setProgress(done);
      const spent = (performance.now() - began) / 1000;
      // The first moments are not typical, so wait before promising anything.
      if (spent > 4 && done > 0.02) setLeft(`about ${formatTime((spent * (1 - done)) / done)} left`);
    });
    if (!recording) return setStep(null);
    if (recording.fps < 22) {
      const advice = scale === 1 ? 'Choose "Fast" render quality, close' : 'Close';
      setWarnings((w) => [...w.filter((x) => !x.startsWith('This device')), `This device drew only ${recording.fps.toFixed(0)} frames per second, so the video may look choppy. ${advice} other tabs and export again.`]);
    }
    setVideo({ url: URL.createObjectURL(recording.blob), name: `blocktown-story.${recording.extension}`, size: recording.blob.size });
    setDone(['writing', 'directing', 'voice', 'rendering']);
    setStep(null);
  });

  const onStop = () => {
    cancelled.current = true;
    player.current?.stop();
  };

  const working = busy !== null;

  return (
    <div className="app">
      <aside className="panel">
        <header>
          <h1>BlockTown <span>Stories</span></h1>
          <p>Turn one idea into a 9:16 blocky story video.</p>
        </header>

        <div className="tabs" role="tablist">
          <button role="tab" aria-selected={mode === 'idea'} onClick={() => setMode('idea')} disabled={working}>Idea mode</button>
          <button role="tab" aria-selected={mode === 'paste'} onClick={() => setMode('paste')} disabled={working}>Paste script</button>
        </div>

        {!groqReady && <p className="notice warn">Script writing is not switched on yet. Paste your own script: the voice and video still work.</p>}

        {mode === 'idea' && (
          <>
            <label htmlFor="idea">Your idea</label>
            <textarea id="idea" rows={3} value={idea} maxLength={500} placeholder="e.g. you get money every time you lie · the taller you are, the richer you are · everyone can hear your thoughts" onChange={(e) => setIdea(e.target.value)} disabled={working} />
            <button className="secondary" onClick={onGenerateScript} disabled={working}>{script ? 'Regenerate script' : 'Generate Script'}</button>
          </>
        )}

        <div className="row">
          <label htmlFor="script">Script</label>
          <span className="count">{words ? `${words} words · about ${Math.round(words / (2.5 * speed))}s` : ''}</span>
        </div>
        <textarea id="script" rows={10} value={script} maxLength={4000} onChange={(e) => setScript(e.target.value)} disabled={working}
          placeholder={mode === 'idea' ? 'Your script appears here. You can edit it before making the video.' : 'Paste your own story here.'} />
        {mode === 'paste' && !script && <button className="link" onClick={() => { writtenFrom.current = null; setScript(EXAMPLE_SCRIPT); }}>Use an example script</button>}

        <label htmlFor="voice">Voice</label>
        <select id="voice" value={voice} disabled={working} onChange={(e) => { const id = voiceOf(e.target.value).id; setVoice(id); localStorage.setItem('blocktown-voice', id); }}>
          {VOICES.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
        </select>

        <label htmlFor="speed">Voice speed <b>{speed.toFixed(2)}×</b></label>
        <input id="speed" type="range" min={0.8} max={1.3} step={0.05} value={speed} onChange={(e) => setSpeed(Number(e.target.value))} disabled={working} />

        <div className="grid2">
          <div>
            <label htmlFor="caption">Caption style</label>
            <select id="caption" value={caption} onChange={(e) => setCaption(e.target.value as CaptionStyle)}>
              {Object.entries(CAPTION_STYLES).map(([id, s]) => <option key={id} value={id}>{s.label}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="quality">Render quality</label>
            <select id="quality" value={scale} onChange={(e) => setScale(Number(e.target.value))} disabled={working}>
              <option value={1}>Full 1080p</option>
              <option value={0.6667}>Fast (slower PCs)</option>
            </select>
          </div>
        </div>

        <button className="primary" onClick={onGenerateVideo} disabled={working}>Generate Video</button>
        <div className="grid2">
          <button className="secondary" onClick={onPreview} disabled={working}>Preview only</button>
          <button className="secondary" onClick={onStop} disabled={busy !== 'preview' && busy !== 'video'}>Stop</button>
        </div>

        <ol className="steps" aria-live="polite">
          {STEPS.map(([id, label]) => (
            <li key={id} className={step === id ? 'active' : done.includes(id) ? 'done' : ''}>{label}</li>
          ))}
        </ol>
        {step === 'rendering' && (
          <div className="bar"><i style={{ width: `${progress * 100}%` }} /></div>
        )}
        {busy === 'video' && step === 'rendering' && <p className="notice">Drawing every frame, so the video plays smoothly. Keep this page open{left && `: ${left}`}.</p>}
        {error && <p className="notice error" role="alert">{error}</p>}
        {warnings.map((w) => <p key={w} className="notice warn">{w}</p>)}
        {video && (
          <a className="download" href={video.url} download={video.name}>Download {video.name.split('.')[1].toUpperCase()} · {(video.size / 1e6).toFixed(1)} MB</a>
        )}
        {shots && (
          <details className="shots">
            <summary>Shot list · {shots.lines.length} shots {shots.ok ? '· all checks pass' : '· check failed'}</summary>
            <ul>{shots.rules.map((x) => <li key={x.text} className={x.ok ? 'ok' : 'bad'}>{x.text}</li>)}</ul>
            <pre>{shots.lines.join('\n')}</pre>
          </details>
        )}
      </aside>

      <main className="preview">
        <div className="phone">
          <canvas key={scale} ref={canvas} aria-label="Video preview" />
        </div>
      </main>
    </div>
  );
}
