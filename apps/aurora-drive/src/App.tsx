import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Compass,
  Crosshair,
  Gauge,
  Maximize2,
  Mic,
  MicOff,
  Navigation,
  Play,
  PlayCircle,
  Power,
  Radio,
  Settings2,
  Smartphone,
  X,
} from 'lucide-react';
import { useTelemetry } from './hooks/useTelemetry';
import type { GpsStatus, Mode, MotionStatus } from './hooks/useTelemetry';
import { useWakeLock } from './hooks/useWakeLock';
import { SprintTimer } from './utils/sprint';
import type { Phase, Splits, Target } from './utils/sprint';
import { THEMES, themeById } from './utils/themes';
import { compass } from './utils/units';
import { loadPBs, loadSettings, savePBs, saveSettings } from './utils/storage';
import type { PBs, Settings } from './utils/storage';
import { splitLine, voice } from './utils/voice';
import { Speedo } from './components/Speedo';
import { GBall } from './components/GBall';
import { SprintPanel } from './components/SprintPanel';

const IN_APP = typeof location !== 'undefined' && location.hostname === 'appassets.androidplatform.net';
const GOOD = '#35f08a';
const WARN = '#ffb000';
const BAD = '#ff3b55';

function Dot({ label, color, pulse }: { label: string; color: string; pulse?: boolean }) {
  return (
    <span className="chip mono" style={{ color }}>
      <span className={`inline-block h-2 w-2 rounded-full ${pulse ? 'pulse' : ''}`} style={{ background: color, boxShadow: `0 0 8px ${color}` }} />
      {label}
    </span>
  );
}

const gpsColor = (s: GpsStatus): [string, boolean] =>
  s === 'ok' ? [GOOD, false] : s === 'sim' ? ['#22e3ff', false] : s === 'searching' ? [WARN, true] : s === 'stale' ? [WARN, false] : s === 'idle' ? ['#7f93a8', false] : [BAD, false];
const motionColor = (s: MotionStatus): [string, boolean] =>
  s === 'ok' ? [GOOD, false] : s === 'sim' ? ['#22e3ff', false] : s === 'waiting' ? [WARN, true] : s === 'needs-permission' ? [WARN, false] : [BAD, false];

export default function App() {
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const [engaged, setEngaged] = useState(false);
  const [mode, setMode] = useState<Mode>('live');
  const [sheet, setSheet] = useState(false);
  const [sprint] = useState(() => new SprintTimer());
  const [snap, setSnap] = useState<{ phase: Phase; splits: Splits }>({ phase: 'idle', splits: {} });
  const [pbs, setPbs] = useState<PBs>(loadPBs);
  const [hits, setHits] = useState<Set<Target>>(new Set());
  const pbsRef = useRef(pbs);
  pbsRef.current = pbs;
  const phaseRef = useRef<Phase>('idle');

  const patch = (p: Partial<Settings>) =>
    setSettings((s) => {
      const next = { ...s, ...p };
      saveSettings(next);
      return next;
    });

  const onSample = useCallback(
    (t: number, kmh: number) => {
      const events = sprint.step(t, kmh);
      for (const e of events) {
        if (e.type === 'launch') setHits(new Set());
        else if (e.type === 'armed') voice.say('Armed. Launch when ready.');
        else if (e.type === 'split') {
          const key = String(e.target) as '30' | '60' | '100';
          const best = pbsRef.current[key];
          const isPB = best === undefined || e.seconds < best;
          if (isPB) {
            const next = { ...pbsRef.current, [key]: e.seconds };
            pbsRef.current = next;
            setPbs(next);
            savePBs(next);
            setHits((h) => new Set(h).add(e.target));
          }
          voice.say(splitLine(e.target, e.seconds, isPB));
        } else if (e.type === 'abort') voice.say('Run aborted.');
      }
      if (events.length || sprint.phase !== phaseRef.current) {
        phaseRef.current = sprint.phase;
        setSnap({ phase: sprint.phase, splits: { ...sprint.splits } });
      }
    },
    [sprint],
  );

  const { state, requestMotion, calibrate, resetPeaks } = useTelemetry(engaged, mode, settings.mount, onSample);
  const wake = useWakeLock(engaged);
  const theme = themeById(settings.theme);

  useEffect(() => {
    const r = document.documentElement.style;
    r.setProperty('--a1', theme.a1);
    r.setProperty('--a2', theme.a2);
    r.setProperty('--cy', theme.cy);
  }, [theme]);
  useEffect(() => {
    voice.enabled = settings.voice;
    if (!settings.voice) voice.stop();
  }, [settings.voice]);

  const gpsOk = useRef(false);
  useEffect(() => {
    if (engaged && mode === 'live' && state.gps === 'ok' && !gpsOk.current) {
      gpsOk.current = true;
      voice.say('GPS lock acquired.');
    }
    if (!engaged || mode !== 'live') gpsOk.current = false;
  }, [engaged, mode, state.gps]);

  const resetRun = () => {
    sprint.reset();
    phaseRef.current = 'idle';
    setSnap({ phase: 'idle', splits: {} });
    setHits(new Set());
  };

  const engage = (m: Mode) => {
    voice.unlock();
    voice.enabled = settings.voice;
    if (m === 'live') void requestMotion();
    resetRun();
    setMode(m);
    setEngaged(true);
    voice.say(m === 'live' ? 'Aurora Drive online. Acquiring GPS.' : 'Demo track engaged. Stand by.', true);
  };
  const switchMode = (m: Mode) => {
    if (m === mode) return;
    resetRun();
    resetPeaks();
    setMode(m);
    if (m === 'live') void requestMotion();
    voice.say(m === 'live' ? 'Live sensors.' : 'Demo track.', true);
  };
  const disengage = () => {
    setEngaged(false);
    setSheet(false);
    resetRun();
    voice.stop();
  };
  const fullscreen = () => {
    const el = document.documentElement;
    if (document.fullscreenElement) void document.exitFullscreen();
    else void el.requestFullscreen?.().catch(() => undefined);
  };
  const resetPBs = () => {
    pbsRef.current = {};
    setPbs({});
    savePBs({});
    setHits(new Set());
  };

  const [gc, gp] = gpsColor(state.gps);
  const [mc, mp] = motionColor(state.motion);
  const secure = typeof window === 'undefined' || window.isSecureContext;
  const timerMs = sprint.displayMs(Date.now());
  const stale = engaged && (state.gps === 'stale' || state.gps === 'searching' || state.gps === 'denied');

  let banner: { text: string; action?: { label: string; run: () => void } } | null = null;
  if (engaged && mode === 'live') {
    if (state.gps === 'denied') banner = { text: 'Location is blocked. Allow location for this app to read speed.' };
    else if (state.gps === 'unsupported') banner = { text: 'This device has no GPS API. Try Demo Track.' };
    else if (state.gps === 'searching') banner = { text: 'Acquiring GPS lock. Clear sky view helps.' };
    else if (state.gps === 'stale') banner = { text: 'GPS signal lost. Waiting for a new fix.' };
    else if (state.motion === 'needs-permission') banner = { text: 'Motion sensors need your permission for G-force.', action: { label: 'ENABLE MOTION', run: () => void requestMotion() } };
    else if (state.motion === 'denied') banner = { text: 'Motion access denied. G-force is off.' };
  }

  return (
    <div
      className="relative flex w-full flex-col overflow-hidden"
      style={{ height: '100dvh', paddingTop: 'env(safe-area-inset-top)', paddingBottom: 'env(safe-area-inset-bottom)', paddingLeft: 'env(safe-area-inset-left)', paddingRight: 'env(safe-area-inset-right)' }}
    >
      <div className="pointer-events-none absolute inset-0 opacity-70" style={{ background: 'radial-gradient(70% 55% at 50% 38%, color-mix(in srgb, var(--a1) 14%, transparent), transparent 70%)' }} />

      <header className="relative z-10 flex flex-wrap items-center gap-x-3 gap-y-1.5 px-3 pb-1 pt-2.5">
        <div className="min-w-0">
          <h1 className="mono text-[14px] font-extrabold leading-none tracking-[0.3em]">AURORA DRIVE</h1>
          <div className="mono mt-1 text-[8.5px] tracking-[0.24em] text-white/40">BY AURORA EMPIRE</div>
        </div>
        <div className="relative mx-1 hidden h-[5px] min-w-[60px] flex-1 overflow-hidden rounded-full bg-white/5 sm:block">
          <div className="scanner-head" />
        </div>
        <div className="ml-auto flex flex-wrap items-center justify-end gap-1.5">
          <Dot label={state.gps === 'sim' ? 'SIM' : 'GPS'} color={gc} pulse={gp} />
          <Dot label="G" color={mc} pulse={mp} />
          <Dot label="AWAKE" color={wake === 'on' ? GOOD : '#7f93a8'} />
          {state.heading !== null && (
            <span className="chip mono text-white/70">
              <Compass size={11} />
              {String(Math.round(state.heading)).padStart(3, '0')}° {compass(state.heading)}
            </span>
          )}
          <button className="chip mono" onClick={() => setSheet(true)} aria-label="Settings">
            <Settings2 size={13} /> MENU
          </button>
        </div>
      </header>
      <div className="relative mx-3 mb-1 h-[4px] overflow-hidden rounded-full bg-white/5 sm:hidden">
        <div className="scanner-head" />
      </div>

      {banner && (
        <div className="relative z-10 mx-3 mt-1 flex items-center gap-3 rounded-xl border border-amber-400/40 bg-amber-400/10 px-3 py-2 text-[12px] text-amber-100">
          <Radio size={14} className="shrink-0" />
          <span className="flex-1">{banner.text}</span>
          {banner.action && (
            <button className="btn btn-primary !px-3 !py-1.5 !text-[11px]" onClick={banner.action.run}>
              {banner.action.label}
            </button>
          )}
        </div>
      )}

      <main className="relative z-10 grid min-h-0 flex-1 grid-cols-2 grid-rows-[minmax(0,1.3fr)_minmax(0,1fr)] gap-2.5 p-2.5 landscape:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)_minmax(0,1fr)] landscape:grid-rows-1">
        <div className="col-span-2 min-h-0 landscape:order-2 landscape:col-span-1">
          <Speedo kmh={state.kmh} unit={settings.unit} peakKmh={state.peaks.kmh} stale={stale && mode === 'live'} onToggleUnit={() => patch({ unit: settings.unit === 'kmh' ? 'mph' : 'kmh' })} />
        </div>
        <div className="min-h-0 overflow-hidden landscape:order-1">
          <GBall gLong={state.gLong} gLat={state.gLat} peaks={state.peaks} />
        </div>
        <div className="min-h-0 overflow-hidden landscape:order-3">
          <SprintPanel phase={snap.phase} timerMs={timerMs} splits={snap.splits} pbs={pbs} hits={hits} onResetPBs={resetPBs} />
        </div>
      </main>

      {sheet && (
        <div className="absolute inset-0 z-40 flex items-end justify-center bg-black/70 landscape:items-center" onClick={() => setSheet(false)}>
          <div className="glass max-h-[92%] w-full max-w-md overflow-y-auto rounded-b-none p-4 landscape:rounded-b-[20px]" style={{ background: 'rgba(8,8,12,0.92)' }} onClick={(e) => e.stopPropagation()}>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="mono text-[12px] font-bold tracking-[0.24em]">COCKPIT</h2>
              <button className="chip" onClick={() => setSheet(false)} aria-label="Close"><X size={14} /></button>
            </div>

            <div className="mono mb-1.5 text-[10px] tracking-[0.2em] text-white/40">SOURCE</div>
            <div className="mb-4 grid grid-cols-2 gap-2">
              {(['live', 'demo'] as Mode[]).map((m) => (
                <button key={m} className={`btn ${mode === m ? 'btn-primary' : ''}`} onClick={() => switchMode(m)}>
                  {m === 'live' ? <Navigation size={15} /> : <PlayCircle size={15} />} {m === 'live' ? 'LIVE SENSORS' : 'DEMO TRACK'}
                </button>
              ))}
            </div>

            <div className="mono mb-1.5 text-[10px] tracking-[0.2em] text-white/40">THEME</div>
            <div className="mb-4 grid gap-2">
              {THEMES.map((t) => (
                <button key={t.id} className={`btn !justify-start ${settings.theme === t.id ? 'btn-primary' : ''}`} onClick={() => patch({ theme: t.id })}>
                  <span className="h-4 w-4 rounded-full" style={{ background: `linear-gradient(135deg, ${t.a1}, ${t.a2})`, boxShadow: `0 0 10px ${t.a1}` }} />
                  {t.name}
                </button>
              ))}
            </div>

            <div className="mono mb-1.5 text-[10px] tracking-[0.2em] text-white/40">UNITS · VOICE · MOUNT</div>
            <div className="mb-2 grid grid-cols-2 gap-2">
              <button className="btn" onClick={() => patch({ unit: settings.unit === 'kmh' ? 'mph' : 'kmh' })}>
                <Gauge size={15} /> {settings.unit === 'kmh' ? 'KM/H' : 'MPH'}
              </button>
              <button className={`btn ${settings.voice ? 'btn-primary' : ''}`} onClick={() => { voice.unlock(); patch({ voice: !settings.voice }); if (!settings.voice) window.setTimeout(() => voice.say('Co-pilot online.'), 50); }}>
                {settings.voice ? <Mic size={15} /> : <MicOff size={15} />} CO-PILOT {settings.voice ? 'ON' : 'OFF'}
              </button>
              <button className="btn col-span-2" onClick={() => patch({ mount: settings.mount === 'upright' ? 'flat' : 'upright' })}>
                <Smartphone size={15} /> {settings.mount === 'upright' ? 'MOUNT: UPRIGHT ON DASH' : 'MOUNT: FLAT, TOP FORWARD'}
              </button>
            </div>
            <div className="mb-4 grid grid-cols-2 gap-2">
              <button className="btn" onClick={calibrate}><Crosshair size={15} /> ZERO G</button>
              <button className="btn" onClick={resetPeaks}>RESET PEAKS</button>
              {!IN_APP && <button className="btn" onClick={fullscreen}><Maximize2 size={15} /> FULLSCREEN</button>}
              <button className="btn" onClick={disengage}><Power size={15} /> DISENGAGE</button>
            </div>
            <p className="text-[11.5px] leading-relaxed text-white/45">
              Speed comes from GPS, so it needs a sky view. G-force comes from your phone’s motion sensors: mount it firmly, then tap ZERO G while parked. Sprints arm after 1 s at a standstill. Only drive when it is safe and legal, and never operate the phone while moving. Use a track or closed road for sprints.
            </p>
          </div>
        </div>
      )}

      {!engaged && (
        <div className="absolute inset-0 z-50 flex items-center justify-center overflow-y-auto bg-[#030305] p-5">
          <div className="pointer-events-none absolute inset-0" style={{ background: 'radial-gradient(60% 45% at 50% 35%, color-mix(in srgb, var(--a1) 22%, transparent), transparent 70%)' }} />
          <div className="relative w-full max-w-sm text-center">
            <div className="relative mx-auto mb-5 h-[6px] w-48 overflow-hidden rounded-full bg-white/5">
              <div className="scanner-head" />
            </div>
            <h1 className="mono text-[26px] font-extrabold tracking-[0.32em]">AURORA</h1>
            <h1 className="mono -mt-1 text-[26px] font-extrabold tracking-[0.5em]" style={{ color: 'var(--a1)', textShadow: '0 0 18px var(--a1)' }}>DRIVE</h1>
            <p className="mono mt-2 text-[10px] tracking-[0.26em] text-white/45">DIGITAL COCKPIT · BY AURORA EMPIRE</p>
            <p className="mx-auto mt-5 max-w-[300px] text-[13px] leading-relaxed text-white/60">
              Live GPS speed, G-force, an automatic 0–100 sprint timer and a voice co-pilot. Nothing leaves your phone.
            </p>
            <div className="mt-6 grid gap-3">
              <button className="btn btn-primary !py-4 !text-[14px]" onClick={() => engage('live')}>
                <Play size={18} /> ENGAGE LIVE SENSORS
              </button>
              <button className="btn !py-3.5" onClick={() => engage('demo')}>
                <PlayCircle size={18} /> DEMO TRACK (TEST INDOORS)
              </button>
            </div>
            {!secure && <p className="mt-4 text-[11.5px] text-amber-300">Live GPS and motion need a secure (https) page. Demo works anywhere.</p>}
            <p className="mx-auto mt-5 max-w-[300px] text-[10.5px] leading-relaxed text-white/35">
              iPhone will ask for motion access once. Keep your eyes on the road: set up before you drive, and only run sprints where it is safe and legal.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
