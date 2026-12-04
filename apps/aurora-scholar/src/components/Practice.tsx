import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronRight, Eye, Lock, Sparkles, X, Loader2, Sigma } from 'lucide-react';
import { BY_ID, subjectMeta } from '../data';
import type { Rating } from '../types';
import { RATING_META, formatSpan, previewDelay } from '../utils/srs';
import type { CardState } from '../utils/srs';
import { checkAnswer } from '../utils/answer';
import { askTutor, aiReady } from '../services/aiTutor';
import type { AiConfig, AiMode } from '../services/aiTutor';
import { Math as M, Tex } from './Tex';

const MARK_COLOR: Record<string, string> = { B1: '#22d3ee', M1: '#8b7bff', A1: '#35f08a' };

interface Props {
  session: string[];
  cards: Record<string, CardState>;
  ai: AiConfig;
  onRate: (id: string, r: Rating) => void;
  onExit: () => void;
  onVault: () => void;
}

export function Practice({ session, cards, ai, onRate, onExit, onVault }: Props) {
  const [queue, setQueue] = useState<string[]>(session);
  const [pos, setPos] = useState(0);
  const [revealed, setRevealed] = useState<boolean[]>([false, false, false, false]);
  const [input, setInput] = useState('');
  const [verdict, setVerdict] = useState<boolean | null>(null);
  const [tally, setTally] = useState<number[]>([0, 0, 0, 0]);
  const [aiText, setAiText] = useState('');
  const [aiBusy, setAiBusy] = useState(false);
  const [aiErr, setAiErr] = useState('');
  const top = useRef<HTMLDivElement>(null);
  const abort = useRef<AbortController | null>(null);

  const id = queue[pos];
  const q = id ? BY_ID[id] : undefined;
  const done = !q;
  const meta = q ? subjectMeta(q.subject) : null;
  const allRevealed = revealed.every(Boolean);

  useEffect(() => {
    top.current?.scrollIntoView({ block: 'start' });
    return () => abort.current?.abort();
  }, [pos]);

  const total = useMemo(() => session.length, [session]);
  const now = Date.now();

  const reveal = (i: number) => setRevealed((r) => r.map((v, j) => (j === i ? true : v)));
  const hintsUsed = revealed.slice(0, 3).filter(Boolean).length;

  const check = () => {
    if (!q) return;
    const res = checkAnswer(input, q.value, q.tolerance);
    setVerdict(res);
  };

  const next = (r: Rating) => {
    if (!q) return;
    onRate(q.id, r);
    setTally((t) => t.map((v, i) => (i === r ? v + 1 : v)));
    if (r === 0) {
      // blackout: see it again a few cards later in this session
      setQueue((qu) => {
        const copy = [...qu];
        copy.splice(Math.min(pos + 4, copy.length), 0, q.id);
        return copy;
      });
    }
    setPos((p) => p + 1);
    setRevealed([false, false, false, false]);
    setInput('');
    setVerdict(null);
    setAiText('');
    setAiErr('');
    setAiBusy(false);
  };

  const ask = async (mode: AiMode) => {
    if (!q) return;
    abort.current?.abort();
    abort.current = new AbortController();
    setAiBusy(true);
    setAiErr('');
    setAiText('');
    try {
      setAiText(await askTutor(ai, q, { mode, signal: abort.current.signal }));
    } catch (e) {
      setAiErr(e instanceof Error ? e.message : 'The AI tutor failed.');
    } finally {
      setAiBusy(false);
    }
  };

  if (done) {
    const n = tally.reduce((a, b) => a + b, 0);
    const good = tally[2] + tally[3];
    return (
      <div className="fadeup space-y-4 pt-6 text-center">
        <div className="text-5xl">🎓</div>
        <h2 className="text-xl font-extrabold">Session complete</h2>
        <p className="text-[13px] text-white/55">{n} ratings · {n ? Math.round((good / n) * 100) : 0}% solid or better</p>
        <div className="grid grid-cols-4 gap-2">
          {RATING_META.map((r) => (
            <div key={r.value} className="glass !rounded-2xl p-2.5">
              <div className="text-[22px] font-extrabold" style={{ color: r.color }}>{tally[r.value]}</div>
              <div className="text-[10px] font-bold tracking-wider text-white/45">{r.label.toUpperCase()}</div>
            </div>
          ))}
        </div>
        <p className="text-[12.5px] text-white/45">Your heatmap has been updated. Weak spots come back first next time.</p>
        <button className="btn btn-primary w-full" onClick={onExit}>Back to heatmap</button>
      </div>
    );
  }

  return (
    <div className="space-y-3.5" ref={top}>
      <div className="flex items-center gap-3">
        <button className="chip !p-2" onClick={onExit} aria-label="End session"><X size={15} /></button>
        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/10">
          <div className="h-full rounded-full transition-all" style={{ width: `${(Math.min(pos, total) / Math.max(total, 1)) * 100}%`, background: meta!.color }} />
        </div>
        <span className="text-[11px] font-bold text-white/50">{Math.min(pos + 1, total)}/{total}</span>
      </div>

      <section key={q.id} className="glass fadeup p-4">
        <div className="mb-2 flex flex-wrap items-center gap-1.5">
          <span className="chip" style={{ color: meta!.color, borderColor: `${meta!.color}66` }}>{meta!.name}</span>
          <span className="chip text-white/60">{q.subtopic}</span>
          <span className="chip text-white/60">{q.marks} marks</span>
          {!cards[q.id] && <span className="chip text-cyan-300">New</span>}
        </div>
        <div className="text-[16px] leading-relaxed"><Tex text={q.prompt} /></div>

        <div className="mt-3.5 flex gap-2">
          <input className="field" inputMode="decimal" placeholder={`Your answer${q.unit ? ` (${q.unit})` : ''}`} value={input} onChange={(e) => { setInput(e.target.value); setVerdict(null); }} onKeyDown={(e) => e.key === 'Enter' && check()} autoComplete="off" />
          <button className="btn" onClick={check} disabled={!input.trim()}>Check</button>
        </div>
        {verdict !== null && (
          <div className="fadeup mt-2 flex items-center gap-2 text-[13px] font-semibold" style={{ color: verdict ? '#35f08a' : '#ffb000' }}>
            {verdict ? <Check size={16} /> : <X size={16} />}
            {verdict ? 'Matches the marking scheme answer.' : 'Not matching yet. Open the steps to find where it went off.'}
          </div>
        )}
        {verdict === null && input.trim() && !Number.isFinite(parseFloat(input.replace(/[^0-9.\-−]/g, ''))) && <div className="mt-2 text-[12px] text-white/40">Enter a number, for example 20 or 1.2e23.</div>}
      </section>

      <div className="flex items-center justify-between px-1">
        <h3 className="text-[11.5px] font-bold tracking-[0.14em] text-white/50">MARKING SCHEME</h3>
        <span className="text-[11px] text-white/35">{hintsUsed ? `${hintsUsed} hint${hintsUsed > 1 ? 's' : ''} used` : 'Try it first'}</span>
      </div>

      {q.steps.map((s, i) => {
        const open = revealed[i];
        const col = MARK_COLOR[s.mark[0] + (s.mark.startsWith('A') ? '1' : s.mark.slice(1))] ?? '#8b7bff';
        return (
          <div key={i} className="glass !rounded-2xl overflow-hidden">
            {open ? (
              <div className="fadeup p-3.5">
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <span className="text-[13px] font-bold">{s.title}</span>
                  <span className="rounded-md px-1.5 py-0.5 text-[10.5px] font-extrabold" style={{ background: `${col}22`, color: col }}>{s.mark}</span>
                </div>
                <div className="text-[14.5px] leading-relaxed text-white/85"><Tex text={s.body} /></div>
              </div>
            ) : (
              <button className="flex w-full items-center gap-3 p-3.5 text-left active:bg-white/5" onClick={() => reveal(i)}>
                <Lock size={15} className="shrink-0 text-white/35" />
                <span className="flex-1 text-[13.5px] font-semibold text-white/70">{s.title}</span>
                <span className="rounded-md px-1.5 py-0.5 text-[10.5px] font-extrabold" style={{ background: `${col}22`, color: col }}>{s.mark}</span>
                <Eye size={15} className="shrink-0 text-white/35" />
              </button>
            )}
          </div>
        );
      })}

      {!allRevealed && (
        <button className="btn w-full" onClick={() => setRevealed([true, true, true, true])}>Reveal everything</button>
      )}

      {allRevealed && (
        <div className="glass fadeup !rounded-2xl p-3.5 text-center" style={{ borderColor: `${meta!.color}55` }}>
          <div className="text-[10.5px] font-bold tracking-[0.16em] text-white/45">ANSWER</div>
          <div className="mt-1 text-[20px]"><M tex={q.answer} /></div>
        </div>
      )}

      {aiReady(ai) && (
        <section className="glass !rounded-2xl p-3.5">
          <div className="mb-2 flex items-center gap-2 text-[12px] font-bold tracking-[0.1em] text-white/55"><Sparkles size={14} /> AI TUTOR</div>
          <div className="grid grid-cols-3 gap-2">
            <button className="btn !px-2 !text-[12px]" disabled={aiBusy} onClick={() => ask('breakdown')}>Break it down</button>
            <button className="btn !px-2 !text-[12px]" disabled={aiBusy} onClick={() => ask('explain')}>Why this?</button>
            <button className="btn !px-2 !text-[12px]" disabled={aiBusy} onClick={() => ask('similar')}>Similar one</button>
          </div>
          {aiBusy && <div className="mt-3 flex items-center gap-2 text-[12.5px] text-white/50"><Loader2 size={14} className="spin" /> Thinking…</div>}
          {aiErr && <div className="mt-3 text-[12.5px] text-rose-300">{aiErr}</div>}
          {aiText && <div className="mt-3 whitespace-pre-wrap text-[14px] leading-relaxed text-white/85"><Tex text={aiText} /></div>}
        </section>
      )}

      <div className="pt-1">
        <div className="mb-2 px-1 text-[11.5px] font-bold tracking-[0.14em] text-white/50">HOW WELL DID YOU RECALL IT?</div>
        <div className="grid grid-cols-2 gap-2.5">
          {RATING_META.map((r) => (
            <button key={r.value} onClick={() => next(r.value)} className="rounded-2xl border p-3 text-left transition active:scale-[0.97]" style={{ borderColor: `${r.color}77`, background: `${r.color}14` }}>
              <div className="flex items-center justify-between">
                <span className="text-[14px] font-extrabold" style={{ color: r.color }}>{r.label}</span>
                <ChevronRight size={14} style={{ color: r.color }} />
              </div>
              <div className="mt-0.5 text-[11px] text-white/50">{r.hint} · next in {r.value === 0 ? '≈10 min' : formatSpan(previewDelay(cards[q.id], r.value, now))}</div>
            </button>
          ))}
        </div>
        {!allRevealed && <p className="mt-2 px-1 text-[11px] text-white/35">Rate honestly. You can rate before opening every step.</p>}
      </div>

      <button onClick={onVault} aria-label="Open formula vault" className="fixed bottom-[92px] right-4 z-30 flex h-12 w-12 items-center justify-center rounded-full border border-violet-300/50 bg-violet-500/30 text-white shadow-[0_0_24px_rgba(139,123,255,0.5)] backdrop-blur-xl active:scale-95">
        <Sigma size={22} />
      </button>
    </div>
  );
}
