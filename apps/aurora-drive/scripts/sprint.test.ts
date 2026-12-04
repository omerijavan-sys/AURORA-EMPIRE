import assert from 'node:assert/strict';
import { SprintTimer, type SprintEvent } from '../src/utils/sprint';
import { toVehicle } from '../src/utils/motion';
import { demoSpeed } from '../src/utils/demo';

/** Constant 3 m/s² launch starting at t0. Returns km/h. */
const ramp = (t0: number, a = 3) => (t: number) => (t < t0 ? 0 : (a * (t - t0) / 1000) * 3.6);
const analytic = (kmh: number, a = 3) => kmh / 3.6 / a;

function run(hz: number, t0: number, opts: { holdMs?: number } = {}) {
  const timer = new SprintTimer();
  const events: SprintEvent[] = [];
  const f = ramp(t0);
  const dt = 1000 / hz;
  for (let t = 0; t <= t0 + 14000; t += dt) events.push(...timer.step(t + 1_700_000_000_000, f(t)));
  void opts;
  return { timer, events };
}

// 10 Hz and 1 Hz (GPS rate): split times within tolerance of the analytic answer.
for (const [hz, tol] of [[10, 0.03], [1, 0.12]] as const) {
  const { timer, events } = run(hz, 3000);
  assert.ok(events.some((e) => e.type === 'armed'), `armed at ${hz} Hz`);
  assert.ok(events.some((e) => e.type === 'launch'));
  for (const target of [30, 60, 100] as const) {
    const got = timer.splits[target]!;
    assert.ok(Math.abs(got - analytic(target)) < tol, `${hz}Hz 0-${target}: ${got.toFixed(3)} vs ${analytic(target).toFixed(3)}`);
  }
  assert.equal(timer.phase, 'done');
  assert.ok(events.some((e) => e.type === 'finish'));
}

// Does not arm while moving, arms only after 1 s stationary.
{
  const t = new SprintTimer();
  assert.equal(t.step(0, 50).length, 0);
  assert.equal(t.phase, 'idle');
  t.step(1000, 0);
  assert.equal(t.phase, 'idle');
  assert.equal(t.step(2100, 0)[0]?.type, 'armed');
}

// Lifting off before 100 km/h aborts but keeps the splits achieved.
{
  const t = new SprintTimer();
  const ev: SprintEvent[] = [];
  const base = 5_000_000;
  for (let i = 0; i <= 30; i++) ev.push(...t.step(base + i * 100, 0));
  for (let i = 1; i <= 40; i++) ev.push(...t.step(base + 3000 + i * 100, Math.min(70, i * 3)));
  for (let i = 1; i <= 10; i++) ev.push(...t.step(base + 7000 + i * 100, 70 - i * 4));
  assert.ok(ev.some((e) => e.type === 'abort' && e.reason === 'lift'));
  assert.ok(t.splits[30] !== undefined && t.splits[60] !== undefined && t.splits[100] === undefined);
}

// A GPS blip that falls back to standstill is a false start, not a run.
{
  const t = new SprintTimer();
  for (let i = 0; i <= 15; i++) t.step(i * 100, 0);
  assert.equal(t.phase, 'armed');
  t.step(1600, 4);
  assert.equal(t.phase, 'running');
  t.step(2100, 0);
  assert.equal(t.phase, 'armed');
}

// Re-arms after a completed run once the car stops again.
{
  const { timer } = run(10, 3000);
  const base = 1_700_000_000_000 + 20000;
  for (let i = 0; i < 25; i++) timer.step(base + i * 100, 0);
  assert.equal(timer.phase, 'armed');
  assert.ok(timer.splits[100] !== undefined, 'last result stays visible while armed');
}

// Axis mapping.
assert.deepEqual(toVehicle(2, 9.8, -3, 0, 'upright'), { long: 3, lat: 2 });
assert.deepEqual(toVehicle(9.8, 2, 0, 90, 'upright'), { long: -0, lat: -2 });
assert.deepEqual(toVehicle(0, 2, 0, 270, 'upright').lat, 2);
assert.deepEqual(toVehicle(1, 2, 9.8, 0, 'flat'), { long: 2, lat: 1 });

// Demo track really does a sub-9 s 0-100 launch and stops again.
{
  const t = new SprintTimer();
  let done = 0;
  for (let ms = 0; ms < 76000; ms += 100) {
    for (const e of t.step(ms, demoSpeed(ms / 1000))) if (e.type === 'finish') { done++; assert.ok(e.seconds > 7 && e.seconds < 10, `demo 0-100 = ${e.seconds}`); }
  }
  assert.equal(done, 2);
}

console.log('sprint tests passed');
