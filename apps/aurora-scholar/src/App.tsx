import { useCallback, useMemo, useState } from 'react';
import { BookOpenCheck, Flame, LayoutGrid, Settings, Sigma, Timer } from 'lucide-react';
import { QUESTIONS, SUBJECTS } from './data';
import type { SubjectId } from './types';
import { buildSession, streak } from './utils/srs';
import { mmss } from './utils/pomodoro';
import { useProgress } from './hooks/useProgress';
import { usePomodoro } from './hooks/usePomodoro';
import { useWakeLock } from './hooks/useWakeLock';
import { loadAiConfig, saveAiConfig } from './services/aiTutor';
import type { AiConfig } from './services/aiTutor';
import { Dashboard } from './components/Dashboard';
import { Practice } from './components/Practice';
import { Vault } from './components/Vault';
import { TimerView, timerColor } from './components/TimerView';
import { SettingsSheet } from './components/SettingsSheet';

type Tab = 'study' | 'practice' | 'vault' | 'timer';

export default function App() {
  const { data, rate, recordFocus, setFocusMinutes, reset, todays } = useProgress();
  const [tab, setTab] = useState<Tab>('study');
  const [subject, setSubject] = useState<SubjectId | 'all'>('all');
  const [session, setSession] = useState<string[] | null>(null);
  const [sessionKey, setSessionKey] = useState(0);
  const [sheet, setSheet] = useState(false);
  const [settings, setSettings] = useState(false);
  const [ai, setAi] = useState<AiConfig>(loadAiConfig);

  const timer = usePomodoro(data.focusMinutes, recordFocus);
  useWakeLock(timer.state.running);

  const startSession = useCallback(
    (opts: { subtopicKey?: string; subject?: SubjectId } = {}) => {
      const ids = buildSession(QUESTIONS, data.cards, Date.now(), { size: 10, ...opts });
      if (!ids.length) return;
      setSession(ids);
      setSessionKey((k) => k + 1);
      setTab('practice');
    },
    [data.cards],
  );

  const days = streak(data.days, Date.now());
  const setAiCfg = (c: AiConfig) => { setAi(c); saveAiConfig(c); };
  const tcolor = timerColor(timer.state.mode, timer.remaining);
  const practiceActive = useMemo(() => session !== null, [session]);

  const navItems: { id: Tab; label: string; icon: typeof Timer }[] = [
    { id: 'study', label: 'Study', icon: LayoutGrid },
    { id: 'practice', label: 'Practice', icon: BookOpenCheck },
    { id: 'vault', label: 'Vault', icon: Sigma },
    { id: 'timer', label: 'Timer', icon: Timer },
  ];

  return (
    <div className="mx-auto flex h-full max-w-lg flex-col" style={{ paddingTop: 'env(safe-area-inset-top)' }}>
      <header className="flex items-center justify-between px-4 pb-2 pt-3">
        <div>
          <div className="bg-gradient-to-r from-violet-300 to-cyan-300 bg-clip-text text-[17px] font-extrabold tracking-[0.2em] text-transparent">AURORA SCHOLAR</div>
          <div className="text-[9px] font-bold tracking-[0.26em] text-white/35">BY AURORA EMPIRE</div>
        </div>
        <div className="flex items-center gap-2">
          {timer.state.running && tab !== 'timer' && (
            <button className="chip font-mono" style={{ color: tcolor, borderColor: `${tcolor}66` }} onClick={() => setTab('timer')} aria-label="Open timer">
              <Timer size={12} /> {mmss(timer.remaining)}
            </button>
          )}
          <span className="chip" style={{ color: days ? '#ff8a3d' : '#94a3b8' }} title="Study streak"><Flame size={12} /> {days}</span>
          <button className="chip !p-2" onClick={() => setSettings(true)} aria-label="Settings"><Settings size={15} /></button>
        </div>
      </header>

      <main className="min-h-0 flex-1 overflow-y-auto px-4 pb-28 pt-2">
        <div hidden={tab !== 'study'}>
          <Dashboard
            cards={data.cards}
            days={data.days}
            reviews={data.reviews}
            subject={subject}
            onSubject={setSubject}
            onSmart={() => startSession(subject === 'all' ? {} : { subject })}
            onDrill={(key) => startSession({ subtopicKey: key })}
          />
        </div>
        <div hidden={tab !== 'practice'}>
          {session ? (
            <Practice key={sessionKey} session={session} cards={data.cards} ai={ai} onRate={rate} onExit={() => { setSession(null); setTab('study'); }} onVault={() => setSheet(true)} />
          ) : (
            <div className="glass mt-6 space-y-3 p-6 text-center">
              <div className="text-4xl">📚</div>
              <p className="text-[14px] text-white/65">Start a 10-question smart session. Due and weak topics come first.</p>
              <button className="btn btn-primary w-full" onClick={() => startSession()}>Start smart session</button>
              <div className="flex flex-wrap justify-center gap-2 pt-1">
                {SUBJECTS.map((s) => (
                  <button key={s.id} className="chip !px-3 !py-2" style={{ color: s.color, borderColor: `${s.color}66` }} onClick={() => startSession({ subject: s.id })}>{s.name}</button>
                ))}
              </div>
            </div>
          )}
        </div>
        <div hidden={tab !== 'vault'} className="h-full">
          <Vault />
        </div>
        <div hidden={tab !== 'timer'}>
          <TimerView
            mode={timer.state.mode}
            running={timer.state.running}
            remaining={timer.remaining}
            total={timer.total}
            focusMinutes={data.focusMinutes}
            alert={timer.alert}
            sessionsToday={todays.sessions}
            minutesToday={todays.minutes}
            onStart={timer.start}
            onPause={timer.pause}
            onReset={timer.reset}
            onMode={timer.mode}
            onMinutes={(m) => { setFocusMinutes(m); timer.minutes(m); }}
            onDismiss={timer.dismiss}
          />
        </div>
      </main>

      <nav className="fixed inset-x-0 bottom-0 z-40 mx-auto max-w-lg border-t border-white/10 bg-[#06070b]/90 backdrop-blur-xl" style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}>
        <div className="grid grid-cols-4">
          {navItems.map(({ id, label, icon: Icon }) => (
            <button key={id} onClick={() => setTab(id)} className="relative flex flex-col items-center gap-1 py-2.5 text-[10.5px] font-bold tracking-wide transition" style={{ color: tab === id ? '#b8acff' : 'rgba(255,255,255,0.4)' }} aria-current={tab === id ? 'page' : undefined}>
              <Icon size={20} />
              {label}
              {id === 'practice' && practiceActive && <span className="absolute right-[30%] top-2 h-2 w-2 rounded-full bg-cyan-300" />}
              {id === 'timer' && timer.state.running && <span className="absolute right-[30%] top-2 h-2 w-2 rounded-full" style={{ background: tcolor }} />}
            </button>
          ))}
        </div>
      </nav>

      {sheet && (
        <div className="fixed inset-0 z-50 flex items-end bg-black/70" onClick={() => setSheet(false)}>
          <div className="mx-auto h-[82%] w-full max-w-lg rounded-t-3xl border border-white/10 p-4" style={{ background: 'rgba(8,9,14,0.97)' }} onClick={(e) => e.stopPropagation()}>
            <Vault autoFocus onClose={() => setSheet(false)} />
          </div>
        </div>
      )}
      {settings && <SettingsSheet ai={ai} onAi={setAiCfg} onReset={reset} onClose={() => setSettings(false)} />}
    </div>
  );
}
