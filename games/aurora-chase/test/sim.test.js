import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CARS, TRACKS, ROAD_HALF, buildTrack, createRace, step, gap, reward } from '../src/sim.js';
import { autopilot } from './autopilot.js';

const run = (options, drive, limit = 400) => {
  const race = createRace(options), seen = {};
  for (let i = 0; i < limit * 60 && (race.state === 'countdown' || race.state === 'racing'); i++) {
    step(race, drive(race), 1 / 60);
    for (const e of race.events) seen[e.type] = (seen[e.type] || 0) + 1;
    const p = race.player;
    assert.ok([p.s, p.d, p.v, p.h].every(Number.isFinite), 'player state stays finite');
    assert.ok(Math.abs(p.d) <= ROAD_HALF, 'player stays on the road');
  }
  return { race, seen };
};

test('every track is a smooth loop that does not cross itself', () => {
  for (const def of TRACKS) {
    const t = buildTrack(def);
    assert.ok(t.length > 2000 && t.length < 4000, `${def.id} length ${t.length}`);
    const sharpest = Math.max(...t.curve.map(Math.abs));
    assert.ok(sharpest < 1 / 40, `${def.id} sharpest bend radius ${1 / sharpest}`);
    for (let i = 0; i < t.n; i += 3) {
      for (let j = i + 20; j < t.n; j += 3) {
        if (t.n - (j - i) < 20) continue;
        assert.ok(Math.hypot(t.xs[i] - t.xs[j], t.zs[i] - t.zs[j]) > 30, `${def.id} sections too close`);
      }
    }
  }
});

test('moving right of the centre line goes to the driver’s right', () => {
  const t = buildTrack(TRACKS[0]), a = t.at(0), b = t.at(0, 5), ahead = t.at(4);
  const fx = ahead.x - a.x, fz = ahead.z - a.z;
  assert.ok((b.x - a.x) * -fz + (b.z - a.z) * fx > 0);
});

test('a careful driver finishes every track in the fastest car', () => {
  TRACKS.forEach((def, trackIndex) => {
    for (const seed of [1, 2, 3]) {
      const { race } = run({ trackIndex, carId: 'duma', seed }, autopilot);
      assert.equal(race.state, 'finished', `${def.id} seed ${seed}: ${race.state} at ${race.player.s}`);
      assert.ok(race.time > 50 && race.time < 240, `${def.id} time ${race.time}`);
      assert.ok(reward(race).total > 0);
    }
  });
});

test('the starter car can win a podium place on the first track', () => {
  const places = [1, 2, 3, 4, 5].map(seed => run({ trackIndex: 0, seed }, autopilot).race);
  assert.ok(places.filter(r => r.state === 'finished' && r.place <= 2).length >= 3, places.map(r => `${r.state}:${r.place}`).join(' '));
});

test('stopping near the police gets you caught', () => {
  const { race, seen } = run({ trackIndex: 2, seed: 4 }, r => (r.time < 20 ? autopilot(r) : { brake: true }));
  assert.equal(race.state, 'caught');
  assert.ok(seen.police >= 1);
  assert.equal(reward(race).prize, 0);
});

test('holding one direction hits the wall but never breaks the game', () => {
  for (const steer of [-1, 1]) {
    const { race, seen } = run({ trackIndex: 1 }, () => ({ steer }), 60);
    assert.ok(seen.wall > 0);
    assert.ok(race.player.s > 0);
  }
});

test('nitro makes the car faster and runs out', () => {
  const race = createRace({ trackIndex: 0 });
  race.traffic.length = 0; race.rivals.length = 0; race.policeDelay = 1e9;
  for (let i = 0; i < 60 * 12; i++) step(race, autopilot(race, false), 1 / 60);
  const cruising = race.player.v;
  race.player.nitro = 1;
  for (let i = 0; i < 60 * 2; i++) step(race, { ...autopilot(race, false), nitro: true }, 1 / 60);
  assert.ok(race.player.v > cruising + 5 && race.player.nitro < 0.6);
  for (let i = 0; i < 60 * 3; i++) step(race, { ...autopilot(race, false), nitro: true }, 1 / 60);
  assert.ok(race.player.nitro < 0.05);
});

test('gap measures the short way round the loop', () => {
  const race = createRace();
  assert.ok(Math.abs(gap(race, 5, race.track.length - 5) - 10) < 1e-6);
  assert.equal(CARS[0].price, 0);
});
