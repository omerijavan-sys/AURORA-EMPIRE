export type PomMode = 'focus' | 'break';

export interface PomState {
  mode: PomMode;
  running: boolean;
  /** Wall-clock end time while running. */
  endsAt: number | null;
  /** Milliseconds left while paused/idle. */
  remaining: number;
  focusMs: number;
  breakMs: number;
}

export const initialPom = (focusMinutes = 25): PomState => ({
  mode: 'focus',
  running: false,
  endsAt: null,
  remaining: focusMinutes * 60_000,
  focusMs: focusMinutes * 60_000,
  breakMs: 5 * 60_000,
});

export const totalMs = (s: PomState): number => (s.mode === 'focus' ? s.focusMs : s.breakMs);
export const remainingMs = (s: PomState, now: number): number => (s.running && s.endsAt !== null ? Math.max(0, s.endsAt - now) : s.remaining);

export function start(s: PomState, now: number): PomState {
  if (s.running) return s;
  const rem = s.remaining > 0 ? s.remaining : totalMs(s);
  return { ...s, running: true, endsAt: now + rem, remaining: rem };
}
export function pause(s: PomState, now: number): PomState {
  if (!s.running) return s;
  return { ...s, running: false, endsAt: null, remaining: remainingMs(s, now) };
}
export function reset(s: PomState): PomState {
  return { ...s, running: false, endsAt: null, remaining: totalMs(s) };
}
export function setMode(s: PomState, mode: PomMode): PomState {
  const n = { ...s, mode, running: false, endsAt: null };
  return { ...n, remaining: totalMs(n) };
}
export function setFocusMinutes(s: PomState, minutes: number): PomState {
  const n = { ...s, focusMs: minutes * 60_000, running: false, endsAt: null };
  return { ...n, remaining: totalMs(n) };
}

/** Advances the clock: returns the new state and, if a block just finished, which one. */
export function tick(s: PomState, now: number): { state: PomState; finished: PomMode | null } {
  if (!s.running || s.endsAt === null || now < s.endsAt) return { state: s, finished: null };
  const next: PomMode = s.mode === 'focus' ? 'break' : 'focus';
  const state = setMode(s, next);
  return { state, finished: s.mode };
}

export const mmss = (ms: number): string => {
  const total = Math.ceil(ms / 1000);
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
};
