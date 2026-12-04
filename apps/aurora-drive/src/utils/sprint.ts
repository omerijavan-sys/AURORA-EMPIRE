/**
 * Automatic sprint timer. Pure logic: feed it (timestampMs, speedKmh) samples.
 * Arms after the car has been stationary, starts at the extrapolated moment of
 * first movement, and logs interpolated 0-30 / 0-60 / 0-100 km/h splits.
 */
export const TARGETS = [30, 60, 100] as const;
export type Target = (typeof TARGETS)[number];
export type Phase = 'idle' | 'armed' | 'running' | 'done';
export type Splits = Partial<Record<Target, number>>;

export type SprintEvent =
  | { type: 'armed' }
  | { type: 'launch' }
  | { type: 'split'; target: Target; seconds: number }
  | { type: 'finish'; seconds: number }
  | { type: 'abort'; reason: 'lift' | 'stall' | 'timeout' };

export const CONFIG = {
  /** At or below this speed the car counts as stationary (GPS noise floor). */
  stopMax: 2,
  /** How long the car must be stationary before the timer arms. */
  armHoldMs: 1000,
  /** Run is abandoned if speed falls this far below its peak (driver lifted/braked). */
  abortDrop: 8,
  /** Movement that stops again within this window is treated as a false start. */
  falseStartMs: 1500,
  maxRunMs: 45000,
};

export class SprintTimer {
  phase: Phase = 'idle';
  splits: Splits = {};
  launchedAt: number | null = null;
  private stillSince: number | null = null;
  private prev: { t: number; v: number } | null = null;
  private peak = 0;

  reset(): void {
    this.phase = 'idle';
    this.splits = {};
    this.launchedAt = null;
    this.stillSince = null;
    this.prev = null;
    this.peak = 0;
  }

  /** Milliseconds since launch while running, otherwise the time of the highest split reached. */
  displayMs(now: number): number {
    if (this.phase === 'running' && this.launchedAt !== null) return Math.max(0, now - this.launchedAt);
    let best = 0;
    for (const t of TARGETS) {
      const s = this.splits[t];
      if (s !== undefined) best = s * 1000;
    }
    return best;
  }

  step(t: number, v: number): SprintEvent[] {
    const events: SprintEvent[] = [];
    const prev = this.prev;
    this.prev = { t, v };
    const still = v <= CONFIG.stopMax;

    if (this.phase === 'idle' || this.phase === 'done') {
      if (still) {
        if (this.stillSince === null) this.stillSince = t;
        if (t - this.stillSince >= CONFIG.armHoldMs) {
          this.phase = 'armed';
          events.push({ type: 'armed' });
        }
      } else {
        this.stillSince = null;
      }
      return events;
    }

    if (this.phase === 'armed') {
      if (still || !prev) return events;
      // First movement: extrapolate the speed slope back to 0 km/h for the true start instant.
      const dt = t - prev.t;
      const slope = dt > 0 ? (v - prev.v) / dt : 0;
      let t0 = slope > 0 ? t - v / slope : prev.t;
      // Never earlier than ~1 s before the last stationary sample, in case it already read a little speed.
      t0 = Math.min(Math.max(t0, prev.t - 1000), t);
      this.launchedAt = t0;
      this.splits = {};
      this.peak = v;
      this.phase = 'running';
      events.push({ type: 'launch' });
      this.measure(prev, t, v, events);
      return events;
    }

    // running
    const p = prev ?? { t, v };
    this.peak = Math.max(this.peak, v);
    this.measure(p, t, v, events);
    if (this.phase !== 'running') return events;

    const elapsed = t - (this.launchedAt ?? t);
    if (still) {
      if (elapsed < CONFIG.falseStartMs) {
        this.phase = 'armed';
        this.launchedAt = null;
        this.splits = {};
      } else {
        this.abort('stall', t, v, events);
      }
    } else if (v < this.peak - CONFIG.abortDrop) {
      this.abort('lift', t, v, events);
    } else if (elapsed > CONFIG.maxRunMs) {
      this.abort('timeout', t, v, events);
    }
    return events;
  }

  private measure(prev: { t: number; v: number }, t: number, v: number, events: SprintEvent[]): void {
    for (const target of TARGETS) {
      if (this.splits[target] !== undefined) continue;
      if (prev.v < target && v >= target) {
        const frac = (target - prev.v) / (v - prev.v);
        const crossing = prev.t + frac * (t - prev.t);
        const seconds = (crossing - (this.launchedAt ?? crossing)) / 1000;
        this.splits[target] = seconds;
        events.push({ type: 'split', target, seconds });
        if (target === TARGETS[TARGETS.length - 1]) {
          this.phase = 'done';
          this.stillSince = null;
          events.push({ type: 'finish', seconds });
        }
      }
    }
  }

  private abort(reason: 'lift' | 'stall' | 'timeout', t: number, v: number, events: SprintEvent[]): void {
    this.phase = 'idle';
    this.stillSince = v <= CONFIG.stopMax ? t : null;
    events.push({ type: 'abort', reason });
  }
}
