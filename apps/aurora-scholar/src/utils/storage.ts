import type { CardState } from './srs';

const KEY = 'aurora-scholar:v1';

export interface Persisted {
  v: 1;
  cards: Record<string, CardState>;
  /** Days (yyyy-mm-dd) on which at least one question was reviewed. */
  days: string[];
  reviews: number;
  pomodoro: { date: string; sessions: number; minutes: number };
  focusMinutes: number;
}

export const EMPTY: Persisted = { v: 1, cards: {}, days: [], reviews: 0, pomodoro: { date: '', sessions: 0, minutes: 0 }, focusMinutes: 25 };

export function load(): Persisted {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return EMPTY;
    const p = JSON.parse(raw) as Partial<Persisted>;
    return { ...EMPTY, ...p, pomodoro: { ...EMPTY.pomodoro, ...(p.pomodoro ?? {}) }, cards: p.cards ?? {}, days: p.days ?? [] };
  } catch {
    return EMPTY;
  }
}

export function save(p: Persisted): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    /* storage unavailable: progress simply will not persist */
  }
}

export function clearAll(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}
