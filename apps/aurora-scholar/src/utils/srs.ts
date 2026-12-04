/**
 * Spaced repetition + mastery scoring.
 * Ratings: 0 Blackout, 1 Hard, 2 Solid, 3 Mastered (SM-2 inspired, tuned for short revision cycles).
 */
import type { Question, Rating } from '../types';
import { subtopicKey } from '../data';

export const MIN = 60_000;
export const DAY = 86_400_000;

export interface CardState {
  ease: number;
  /** Days until the next review (0 = same session). */
  interval: number;
  due: number;
  reps: number;
  lapses: number;
  /** 0-100 mastery estimate. */
  score: number;
  last: number;
  seen: number;
}

export const RATING_META: { value: Rating; label: string; hint: string; color: string; target: number }[] = [
  { value: 0, label: 'Blackout', hint: 'No idea', color: '#ff3b55', target: 0 },
  { value: 1, label: 'Hard', hint: 'Struggled', color: '#ffb000', target: 40 },
  { value: 2, label: 'Solid', hint: 'Got it', color: '#22d3ee', target: 75 },
  { value: 3, label: 'Mastered', hint: 'Easy', color: '#35f08a', target: 100 },
];

export function review(prev: CardState | undefined, rating: Rating, now: number): CardState {
  const c: CardState = prev ? { ...prev } : { ease: 2.5, interval: 0, due: now, reps: 0, lapses: 0, score: 0, last: now, seen: 0 };
  const target = RATING_META[rating].target;
  const first = c.seen === 0;
  c.score = first ? target : Math.round(c.score * 0.4 + target * 0.6);
  c.seen += 1;
  c.last = now;
  if (rating === 0) {
    c.lapses += 1;
    c.reps = 0;
    c.ease = Math.max(1.3, c.ease - 0.2);
    c.interval = 0;
    c.due = now + 10 * MIN;
    return c;
  }
  if (rating === 1) {
    c.ease = Math.max(1.3, c.ease - 0.15);
    c.interval = c.interval < 1 ? 1 : Math.max(1, Math.round(c.interval * 1.2));
  } else if (rating === 2) {
    c.interval = c.reps === 0 ? 1 : c.reps === 1 ? 3 : Math.round(c.interval * c.ease);
  } else {
    c.ease = Math.min(3.0, c.ease + 0.1);
    c.interval = c.reps === 0 ? 4 : Math.round(Math.max(c.interval, 1) * c.ease * 1.3);
  }
  c.reps += 1;
  c.due = now + c.interval * DAY;
  return c;
}

/** Milliseconds until the card would next be due if rated `rating` now. */
export const previewDelay = (prev: CardState | undefined, rating: Rating, now: number): number => review(prev, rating, now).due - now;

export function formatSpan(ms: number): string {
  if (ms < 60 * MIN) return `${Math.max(1, Math.round(ms / MIN))} min`;
  const d = ms / DAY;
  if (d < 1.5) return '1 day';
  if (d < 14) return `${Math.round(d)} days`;
  if (d < 60) return `${Math.round(d / 7)} wk`;
  return `${Math.round(d / 30)} mo`;
}

/** Mastery with a gentle penalty for overdue cards (forgetting). Unseen = 0. */
export function effectiveScore(c: CardState | undefined, now: number): number {
  if (!c) return 0;
  const overdueDays = Math.max(0, (now - c.due) / DAY);
  const decay = Math.min(0.4, overdueDays * 0.03);
  return c.score * (1 - decay);
}

export interface CellStats {
  key: string;
  total: number;
  seen: number;
  due: number;
  /** 0-100 average over ALL questions in the subtopic (unseen count as 0). */
  readiness: number;
}

export function statsBySubtopic(questions: Question[], cards: Record<string, CardState>, now: number): Map<string, CellStats> {
  const map = new Map<string, CellStats & { sum: number }>();
  for (const q of questions) {
    const key = subtopicKey(q);
    let s = map.get(key);
    if (!s) map.set(key, (s = { key, total: 0, seen: 0, due: 0, readiness: 0, sum: 0 }));
    const c = cards[q.id];
    s.total += 1;
    if (c) {
      s.seen += 1;
      if (c.due <= now) s.due += 1;
    }
    s.sum += effectiveScore(c, now);
  }
  for (const s of map.values()) s.readiness = s.total ? Math.round(s.sum / s.total) : 0;
  return map;
}

export function overallReadiness(stats: Map<string, CellStats>, subjectOf: (key: string) => string, subject?: string): number {
  let total = 0;
  let sum = 0;
  for (const s of stats.values()) {
    if (subject && subjectOf(s.key) !== subject) continue;
    total += s.total;
    sum += s.readiness * s.total;
  }
  return total ? Math.round(sum / total) : 0;
}

export interface SessionOptions {
  size?: number;
  subtopicKey?: string;
  subject?: string;
}

/**
 * Smart session: overdue cards first (weakest first), then unseen questions from the weakest
 * subtopics, then early reviews. Interleaves subtopics so no two neighbours match when avoidable.
 */
export function buildSession(questions: Question[], cards: Record<string, CardState>, now: number, opts: SessionOptions = {}): string[] {
  const size = opts.size ?? 10;
  const pool = questions.filter((q) => (!opts.subject || q.subject === opts.subject) && (!opts.subtopicKey || subtopicKey(q) === opts.subtopicKey));
  const stats = statsBySubtopic(questions, cards, now);
  const eff = (q: Question) => effectiveScore(cards[q.id], now);
  const readiness = (q: Question) => stats.get(subtopicKey(q))?.readiness ?? 0;

  const due = pool.filter((q) => cards[q.id] && cards[q.id].due <= now).sort((a, b) => eff(a) - eff(b) || a.id.localeCompare(b.id));
  const fresh = pool.filter((q) => !cards[q.id]).sort((a, b) => readiness(a) - readiness(b) || a.difficulty - b.difficulty || a.id.localeCompare(b.id));
  const early = pool.filter((q) => cards[q.id] && cards[q.id].due > now).sort((a, b) => eff(a) - eff(b) || cards[a.id].due - cards[b.id].due);

  const picked: Question[] = [];
  const take = (list: Question[], max: number) => {
    for (const q of list) {
      if (picked.length >= max) break;
      if (!picked.includes(q)) picked.push(q);
    }
  };
  take(due, Math.ceil(size * 0.7));
  take(interleave(fresh), size);
  take(due, size);
  take(early, size);
  return spread(picked).map((q) => q.id);
}

/** Round-robin across subtopics so new questions are not all from one area. */
function interleave(list: Question[]): Question[] {
  const groups = new Map<string, Question[]>();
  for (const q of list) {
    const k = subtopicKey(q);
    groups.set(k, [...(groups.get(k) ?? []), q]);
  }
  const out: Question[] = [];
  const lists = [...groups.values()];
  for (let i = 0; out.length < list.length; i++) {
    for (const g of lists) if (g[i]) out.push(g[i]);
  }
  return out;
}

/** Reorder so consecutive questions come from different subtopics where possible. */
function spread(list: Question[]): Question[] {
  const rest = [...list];
  const out: Question[] = [];
  while (rest.length) {
    const prev = out[out.length - 1];
    let i = rest.findIndex((q) => !prev || subtopicKey(q) !== subtopicKey(prev));
    if (i < 0) i = 0;
    out.push(rest.splice(i, 1)[0]);
  }
  return out;
}

export const dayKey = (t: number): string => {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** Consecutive study days ending today (or yesterday, so the streak survives until tonight). */
export function streak(days: string[], now: number): number {
  const set = new Set(days);
  let n = 0;
  let t = now;
  if (!set.has(dayKey(t))) t -= DAY;
  while (set.has(dayKey(t))) {
    n++;
    t -= DAY;
  }
  return n;
}

/** Heatmap colour: unseen subtopics are neutral, others run crimson → amber → green by readiness. */
export function heatColor(stats: CellStats): { bg: string; border: string; text: string } {
  if (stats.seen === 0) return { bg: 'rgba(255,255,255,0.04)', border: 'rgba(255,255,255,0.12)', text: '#94a3b8' };
  const r = Math.max(0, Math.min(100, stats.readiness));
  const hue = Math.round((r / 100) * 140);
  return { bg: `hsla(${hue}, 85%, 50%, 0.16)`, border: `hsla(${hue}, 90%, 58%, 0.7)`, text: `hsl(${hue}, 95%, 70%)` };
}
