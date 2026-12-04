import { useMemo } from 'react';
import { Flame, Play, Target } from 'lucide-react';
import { QUESTIONS, SUBJECTS, TREE, subjectMeta } from '../data';
import type { SubjectId } from '../types';
import { heatColor, overallReadiness, statsBySubtopic, streak } from '../utils/srs';
import type { CardState } from '../utils/srs';
import { Ring } from './Ring';

interface Props {
  cards: Record<string, CardState>;
  days: string[];
  reviews: number;
  subject: SubjectId | 'all';
  onSubject: (s: SubjectId | 'all') => void;
  onSmart: () => void;
  onDrill: (key: string) => void;
}

export function Dashboard({ cards, days, reviews, subject, onSubject, onSmart, onDrill }: Props) {
  const now = Date.now();
  const stats = useMemo(() => statsBySubtopic(QUESTIONS, cards, now), [cards, now]);
  const subjectOf = (key: string) => key.split('/')[0];
  const overall = overallReadiness(stats, subjectOf, subject === 'all' ? undefined : subject);
  const dueNow = QUESTIONS.filter((q) => (subject === 'all' || q.subject === subject) && cards[q.id] && cards[q.id].due <= now).length;
  const unseen = QUESTIONS.filter((q) => (subject === 'all' || q.subject === subject) && !cards[q.id]).length;
  const tree = TREE.filter((t) => subject === 'all' || t.subject === subject);
  const weakest = [...stats.values()]
    .filter((s) => subject === 'all' || subjectOf(s.key) === subject)
    .sort((a, b) => a.readiness - b.readiness || a.seen - b.seen)
    .slice(0, 3);
  const days_ = streak(days, now);
  const ringColor = overall >= 75 ? '#35f08a' : overall >= 45 ? '#ffb000' : overall > 0 ? '#ff3b55' : '#8b7bff';

  return (
    <div className="space-y-4">
      <section className="glass flex items-center gap-4 p-4">
        <Ring pct={overall / 100} size={104} stroke={9} color={ringColor}>
          <span className="text-[26px] font-extrabold leading-none">{overall}%</span>
          <span className="mt-0.5 text-[9px] font-bold tracking-[0.16em] text-white/45">READY</span>
        </Ring>
        <div className="min-w-0 flex-1">
          <h2 className="text-[13px] font-bold tracking-[0.14em] text-white/55">KCSE READINESS</h2>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            <span className="chip" style={{ color: dueNow ? '#ffb000' : '#94a3b8' }}>{dueNow} due</span>
            <span className="chip text-white/70">{unseen} new</span>
            <span className="chip" style={{ color: days_ ? '#ff8a3d' : '#94a3b8' }}><Flame size={12} /> {days_} day{days_ === 1 ? '' : 's'}</span>
          </div>
          <button className="btn btn-primary mt-3 w-full" onClick={onSmart}>
            <Play size={16} /> Smart session
          </button>
        </div>
      </section>

      <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4">
        {([{ id: 'all', name: 'All subjects', color: '#e8ecf4' }, ...SUBJECTS] as { id: SubjectId | 'all'; name: string; color: string }[]).map((s) => (
          <button key={s.id} onClick={() => onSubject(s.id)} className="chip shrink-0 !px-3.5 !py-2 !text-[12.5px]" style={subject === s.id ? { borderColor: s.color, color: s.color, background: `${s.color}1f` } : undefined}>
            {s.name}
          </button>
        ))}
      </div>

      {weakest.length > 0 && (
        <section className="glass p-3.5">
          <div className="mb-2 flex items-center gap-2 text-[12px] font-bold tracking-[0.12em] text-white/55"><Target size={14} /> FOCUS NEXT</div>
          <div className="space-y-2">
            {weakest.map((s) => {
              const node = TREE.flatMap((t) => t.subtopics).find((x) => x.key === s.key)!;
              const col = heatColor(s);
              return (
                <button key={s.key} onClick={() => onDrill(s.key)} className="flex w-full items-center gap-3 rounded-xl border border-white/10 bg-black/25 px-3 py-2.5 text-left active:scale-[0.99]">
                  <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: subjectMeta(node.subject).color }} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13.5px] font-semibold">{node.subtopic}</span>
                    <span className="block truncate text-[11px] text-white/45">{subjectMeta(node.subject).name} · {node.topic}</span>
                  </span>
                  <span className="text-[13px] font-bold" style={{ color: col.text }}>{s.seen === 0 ? 'New' : `${s.readiness}%`}</span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      <section>
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-[12px] font-bold tracking-[0.14em] text-white/55">MASTERY HEATMAP</h2>
          <span className="text-[10.5px] text-white/35">{reviews} reviews</span>
        </div>
        <div className="space-y-4">
          {tree.map((t) => (
            <div key={t.subject + t.topic}>
              <div className="mb-1.5 flex items-center gap-2 text-[12.5px] font-bold" style={{ color: subjectMeta(t.subject).color }}>
                <span className="h-2 w-2 rounded-full" style={{ background: subjectMeta(t.subject).color }} />
                {subjectMeta(t.subject).name} · {t.topic}
              </div>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                {t.subtopics.map((s) => {
                  const st = stats.get(s.key)!;
                  const col = heatColor(st);
                  return (
                    <button key={s.key} onClick={() => onDrill(s.key)} aria-label={`${s.subtopic}: ${st.seen ? st.readiness + ' percent' : 'not started'}`} className="relative flex min-h-[88px] flex-col justify-between rounded-2xl border p-3 text-left transition active:scale-[0.97]" style={{ background: col.bg, borderColor: col.border }}>
                      <span className="text-[12px] font-semibold leading-tight text-white/90">{s.subtopic}</span>
                      <span className="mt-2 flex items-end justify-between">
                        <span className="text-[22px] font-extrabold leading-none" style={{ color: col.text }}>{st.seen ? `${st.readiness}%` : '--'}</span>
                        <span className="text-[10px] text-white/45">{st.seen}/{st.total}</span>
                      </span>
                      {st.due > 0 && <span className="absolute right-2 top-2 rounded-full bg-amber-400/90 px-1.5 text-[9.5px] font-bold text-black">{st.due} due</span>}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
        <div className="mt-3 flex items-center gap-2 text-[10px] text-white/40">
          <span>Weak</span>
          <span className="h-2 flex-1 rounded-full" style={{ background: 'linear-gradient(90deg, hsl(0,85%,50%), hsl(70,85%,50%), hsl(140,85%,50%))' }} />
          <span>Strong</span>
          <span className="ml-2 inline-block h-3 w-3 rounded border border-white/20 bg-white/5" /> <span>Not started</span>
        </div>
      </section>
    </div>
  );
}
