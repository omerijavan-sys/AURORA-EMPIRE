// Game rules and physics. No graphics here, so the whole race can be tested without a screen.
// Cars are tracked relative to the road: s = distance along it, d = metres right of the centre.

export const ROAD_HALF = 9;
const WALL = ROAD_HALF - 1.1;
const LANES = [-6.4, -2.2, 2.2, 6.4];
const CAR_LENGTH = 4.4;
const CAR_WIDTH = 2.1;

export const CARS = [
  { id: 'savanna', name: 'Savanna GT', price: 0, top: 58, accel: 17, turn: 1.35, mass: 1, color: 0xfbbf24 },
  { id: 'kifaru', name: 'Kifaru V8', price: 1500, top: 64, accel: 17, turn: 1.28, mass: 1.45, color: 0xd22d3a },
  { id: 'duma', name: 'Duma RS', price: 3500, top: 70, accel: 22, turn: 1.6, mass: 0.95, color: 0x7c3aed },
];

// Each track is a closed loop: [angle in turns, distance from the middle in metres].
const loop = radii => radii.map((r, i) => {
  const a = (i / radii.length) * Math.PI * 2;
  return [Math.cos(a) * r, Math.sin(a) * r];
});

export const TRACKS = [
  { id: 'kisii', name: 'Kisii Hills', blurb: 'Tea country in the afternoon', laps: 2, traffic: 7, police: 1, policeAfter: 14, rivalTop: 52,
    points: loop([420, 440, 360, 330, 400, 470, 430, 350, 380, 450, 400, 370]) },
  { id: 'nairobi', name: 'Nairobi Night', blurb: 'City lights and heavy traffic', laps: 2, traffic: 11, police: 2, policeAfter: 10, rivalTop: 60,
    points: loop([450, 350, 340, 460, 480, 370, 300, 420, 470, 380, 330, 420, 400, 350]) },
  { id: 'coast', name: 'Coast Road', blurb: 'Palms at sunset, police in force', laps: 2, traffic: 9, police: 3, policeAfter: 8, rivalTop: 63,
    points: loop([500, 480, 380, 320, 400, 520, 540, 430, 340, 380, 470, 420]) },
];

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const approach = (v, goal, by) => (v < goal ? Math.min(goal, v + by) : Math.max(goal, v - by));

function catmull(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  return 0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (3 * p1 - p0 - 3 * p2 + p3) * t3);
}

export function buildTrack(def) {
  const pts = def.points, count = pts.length, fine = [];
  for (let i = 0; i < count; i++) {
    const [a, b, c, e] = [-1, 0, 1, 2].map(o => pts[(i + o + count) % count]);
    for (let j = 0; j < 80; j++) {
      const t = j / 80;
      fine.push([catmull(a[0], b[0], c[0], e[0], t), catmull(a[1], b[1], c[1], e[1], t)]);
    }
  }
  const cum = [0];
  for (let i = 1; i <= fine.length; i++) {
    const p = fine[i % fine.length], q = fine[i - 1];
    cum.push(cum[i - 1] + Math.hypot(p[0] - q[0], p[1] - q[1]));
  }
  const length = cum[fine.length];
  const n = Math.round(length / 4), ds = length / n, xs = [], zs = [];
  for (let i = 0, j = 0; i < n; i++) {
    const s = i * ds;
    while (cum[j + 1] < s) j++;
    const t = (s - cum[j]) / (cum[j + 1] - cum[j]);
    const p = fine[j], q = fine[(j + 1) % fine.length];
    xs.push(p[0] + (q[0] - p[0]) * t);
    zs.push(p[1] + (q[1] - p[1]) * t);
  }
  const heading = [];
  for (let i = 0; i < n; i++) {
    const tx = xs[(i + 1) % n] - xs[(i - 1 + n) % n], tz = zs[(i + 1) % n] - zs[(i - 1 + n) % n];
    heading.push(Math.atan2(-tx, tz)); // positive means turned to the right
  }
  const turn = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
  const curve = heading.map((_, i) => turn(heading[(i - 2 + n) % n], heading[(i + 2) % n]) / (4 * ds));
  const index = s => {
    const u = (((s % length) + length) % length) / ds;
    const i = Math.floor(u) % n;
    return [i, (i + 1) % n, u - Math.floor(u)];
  };
  return {
    length, n, ds, xs, zs, heading, curve,
    curveAt(s) { const [i, j, t] = index(s); return curve[i] + (curve[j] - curve[i]) * t; },
    // World position and direction of the point d metres right of the centre line at distance s.
    at(s, d = 0) {
      const [i, j, t] = index(s);
      const h = heading[i] + turn(heading[i], heading[j]) * t;
      return { x: xs[i] + (xs[j] - xs[i]) * t - Math.cos(h) * d, z: zs[i] + (zs[j] - zs[i]) * t - Math.sin(h) * d, heading: h };
    },
  };
}

export function random(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createRace({ trackIndex = 0, carId = 'savanna', seed = 1 } = {}) {
  const def = TRACKS[trackIndex], track = buildTrack(def), rand = random(seed);
  const car = CARS.find(c => c.id === carId) || CARS[0];
  const body = (kind, s, d, v, mass) => ({ kind, s, d, v, mass, h: 0, hitFor: 0 });
  const player = { ...body('player', -6, 2.2, 0, car.mass), car, nitro: 0.5, boosting: false, drifting: false, steer: 0 };
  const rivals = [[8, -2.2], [16, 2.2], [24, -6.4]].map(([s, d], i) => ({
    ...body('rival', s, d, 0, 1), name: ['Zuri', 'Baraka', 'Imani'][i], skill: [0.95, 0.985, 1.015][i], line: [-2.5, 0.5, 3][i],
    finishTime: null, color: [0x22c1c3, 0x4ade80, 0xf472b6][i],
  }));
  const traffic = [];
  for (let i = 0; i < def.traffic; i++) {
    const t = body('traffic', 120 + ((track.length - 180) * i) / def.traffic + rand() * 40, LANES[Math.floor(rand() * 4)], 17 + rand() * 9, 1.1);
    t.cruise = t.v;
    t.color = [0xe5e7eb, 0x64748b, 0x2563eb, 0x0f766e, 0xb45309][Math.floor(rand() * 5)];
    traffic.push(t);
  }
  return {
    trackIndex, def, track, rand, player, rivals, traffic, police: [],
    state: 'countdown', countdown: 3, time: 0, lap: 1, capture: 0, policeDelay: def.policeAfter,
    nearMisses: 0, policeStopped: 0, place: 4, events: [],
  };
}

// Signed distance from b to a along the loop, in the range half a lap either way.
export const gap = (race, a, b) => {
  const L = race.track.length;
  return ((((a - b) % L) + L * 1.5) % L) - L / 2;
};

function drivePlayer(race, input, dt) {
  const p = race.player, car = p.car, k = race.track.curveAt(p.s);
  const steer = clamp(input.steer || 0, -1, 1);
  p.steer = approach(p.steer, steer, dt * 7);
  p.drifting = !!input.brake && Math.abs(steer) > 0.2 && p.v > 24;
  p.boosting = !!input.nitro && p.nitro > 0.02;
  const top = car.top * (p.boosting ? 1.28 : 1);
  let push = car.accel * (1 - (p.v / top) ** 2) + (p.boosting ? 15 : 0);
  if (p.v > top) push = -9;
  if (input.brake) push = p.drifting ? -6 : -34;
  p.v = clamp(p.v + push * dt, 0, car.top * 1.3);
  if (p.boosting) p.nitro = Math.max(0, p.nitro - dt / 3.5);
  else p.nitro = Math.min(1, p.nitro + dt * (p.drifting ? 0.22 : 0.025));

  const along = (p.v * Math.cos(p.h)) / (1 - p.d * k);
  const grip = car.turn * Math.min(1, p.v / 12) * (1 - 0.3 * Math.min(1, p.v / car.top)) * (p.drifting ? 1.4 : 1);
  // The car follows most of each bend by itself, so thumbs only need to place it and finish the turn.
  let yaw = k * along * 0.72 + p.steer * grip;
  if (Math.abs(steer) < 0.05) yaw -= p.h * 2.4;
  p.h = clamp(p.h + (yaw - k * along) * dt, -0.55, 0.55);
  p.s += along * dt;
  p.d += p.v * Math.sin(p.h) * dt;
}

function driveRival(race, r, dt) {
  const bend = Math.max(Math.abs(race.track.curveAt(r.s + 20)), Math.abs(race.track.curveAt(r.s + 50)), 1e-4);
  const lead = r.s - race.player.s;
  const band = lead > 110 ? 0.9 : lead < -140 ? 1.1 : 1;
  const goal = Math.min(race.def.rivalTop * r.skill, Math.sqrt(34 / bend)) * band;
  r.v = approach(r.v, goal, (r.v < goal ? 14 : 24) * dt);
  let want = clamp(race.track.curveAt(r.s + 30) * 260 + r.line, -6.8, 6.8);
  for (const o of [...race.traffic, ...race.police, race.player, ...race.rivals]) {
    if (o === r) continue;
    const ahead = gap(race, o.s, r.s);
    if (ahead > 0 && ahead < 28 && Math.abs(o.d - want) < 3 && o.v < r.v) want = clamp(o.d + (o.d > 0 ? -3.8 : 3.8), -6.8, 6.8);
  }
  const side = clamp((want - r.d) * 2, -7, 7);
  r.d += side * dt;
  r.h = Math.atan2(side, Math.max(10, r.v));
  r.s += r.v * dt;
}

function driveTraffic(race, t, dt) {
  t.v = approach(t.v, t.cruise, 6 * dt);
  t.s += t.v * dt;
  t.h = 0;
  if (gap(race, t.s, race.player.s) < -170) {
    t.s = race.player.s + 260 + race.rand() * 320;
    t.d = LANES[Math.floor(race.rand() * 4)];
    t.v = t.cruise;
    t.passed = false;
  }
}

const wantedPolice = race => (race.time < race.policeDelay ? 0 : Math.min(3, race.def.police + (race.lap > 1 ? 1 : 0)));

function managePolice(race, dt) {
  const p = race.player;
  race.police = race.police.filter(c => !(c.stopped && gap(race, c.s, p.s) < -80));
  race.spawnWait = Math.max(0, (race.spawnWait || 0) - dt);
  const active = race.police.filter(c => !c.stopped).length;
  if (active < wantedPolice(race) && race.spawnWait === 0) {
    const c = { kind: 'police', s: p.s - 75, d: LANES[Math.floor(race.rand() * 4)], v: Math.max(30, p.v), mass: 1.25, h: 0, hitFor: 0, health: 2, stopped: false, spin: 0 };
    race.police.push(c);
    race.spawnWait = 5;
    race.events.push({ type: 'police' });
  }
}

function drivePolice(race, c, dt) {
  const p = race.player;
  if (c.stopped) {
    c.v = approach(c.v, 0, 28 * dt);
    c.spin += c.v * dt * 0.25;
    c.h = c.spin;
    c.s += c.v * 0.6 * dt;
    return;
  }
  const behind = gap(race, p.s, c.s); // positive while the police car is behind the player
  const bend = Math.max(Math.abs(race.track.curveAt(c.s + 25)), 1e-4);
  let goal;
  if (behind > 110) goal = p.car.top * 1.18;
  else if (behind > -3) goal = Math.max(26, Math.min(p.car.top * 0.99, p.v + 11));
  else goal = Math.max(9, p.v * 0.82); // in front: slow down and block
  goal = Math.min(goal, Math.sqrt(48 / bend));
  if (c.hitFor > 0) goal *= 0.8;
  c.v = approach(c.v, goal, (c.v < goal ? 20 : 26) * dt);
  let want = Math.abs(behind) < 40 ? p.d : p.d * 0.6;
  if (behind > 3 && behind < 11) want = p.d + (c.d >= p.d ? 2.4 : -2.4); // come alongside before leaning in
  for (const t of race.traffic) {
    const ahead = gap(race, t.s, c.s);
    // Police drivers look further ahead the faster they close on traffic.
    if (ahead > 0 && ahead < 14 + (c.v - t.v) * 1.2 && Math.abs(t.d - want) < 3) want = t.d + (t.d > 0 ? -3.8 : 3.8);
  }
  const side = clamp((clamp(want, -7.5, 7.5) - c.d) * 2.4, -8, 8);
  c.d += side * dt;
  c.h = Math.atan2(side, Math.max(10, c.v));
  c.s += c.v * dt;
}

function stopPolice(race, c) {
  if (c.stopped) return;
  c.stopped = true;
  race.policeStopped += 1;
  race.spawnWait = 8;
  race.events.push({ type: 'policeStopped' });
}

function collide(race, a, b) {
  const ds = gap(race, a.s, b.s), dd = a.d - b.d;
  if (Math.abs(ds) >= CAR_LENGTH || Math.abs(dd) >= CAR_WIDTH) return;
  const fresh = a.hitFor === 0 && b.hitFor === 0;
  const total = a.mass + b.mass, shareA = b.mass / total, shareB = a.mass / total;
  const sideA = a.v * Math.sin(a.h), sideB = b.v * Math.sin(b.h);
  const alongside = Math.abs(ds) / CAR_LENGTH < Math.abs(dd) / CAR_WIDTH;
  let force;
  if (alongside) {
    const dir = Math.sign(dd) || 1, overlap = CAR_WIDTH - Math.abs(dd);
    a.d += dir * overlap * shareA;
    b.d -= dir * overlap * shareB;
    force = Math.abs(sideA - sideB);
    if (a.kind === 'player') a.h *= 0.4;
    a.v *= fresh ? 0.97 : 1;
    b.v *= fresh ? 0.97 : 1;
  } else {
    const [front, rear] = ds > 0 ? [a, b] : [b, a];
    const overlap = CAR_LENGTH - Math.abs(ds);
    front.s += overlap * 0.5;
    rear.s -= overlap * 0.5;
    force = Math.max(0, rear.v - front.v);
    const shared = (front.v * front.mass + rear.v * rear.mass) / total;
    if (force > 0) {
      front.v = shared + force * 0.2 * (rear.mass / total);
      rear.v = shared * 0.88;
    }
  }
  if (!fresh) return;
  a.hitFor = b.hitFor = 0.45;
  const involved = a.kind === 'player' ? b : b.kind === 'player' ? a : null;
  if (involved) {
    race.events.push({ type: 'hit', force });
    if (involved.kind === 'police') {
      race.player.v *= 0.9;
      // A hard sideways shove, helped by nitro or a heavy car, wears a police car down.
      if (alongside && (force > 3 || race.player.boosting)) involved.health -= race.player.mass > 1.2 ? 2 : 1;
      if (involved.health <= 0) stopPolice(race, involved);
    }
    if (involved.kind === 'traffic') race.policeDelay = Math.min(race.policeDelay, race.time + 1.5);
  }
  const cop = a.kind === 'police' ? a : b.kind === 'police' ? b : null;
  if (cop && (a.kind === 'traffic' || b.kind === 'traffic') && force > 24) stopPolice(race, cop);
}

function walls(race, c) {
  if (Math.abs(c.d) <= WALL) return;
  const dir = Math.sign(c.d), into = Math.max(0, dir * Math.sin(c.h));
  c.d = dir * WALL;
  if (c.kind === 'police' && c.hitFor > 0.2 && !c.stopped) {
    c.health -= 1;
    if (c.health <= 0) stopPolice(race, c);
  }
  if (c.kind !== 'player') return;
  if (into > 0.02) {
    c.v *= 1 - Math.min(0.35, into * 0.7);
    c.h = -c.h * 0.3;
    race.events.push({ type: 'wall', force: into * c.v });
  }
}

export function step(race, input, dt) {
  race.events.length = 0;
  if (race.state === 'countdown') {
    const before = Math.ceil(race.countdown);
    race.countdown -= dt;
    if (race.countdown <= 0) { race.state = 'racing'; race.events.push({ type: 'go' }); }
    else if (Math.ceil(race.countdown) !== before) race.events.push({ type: 'tick' });
    return race;
  }
  if (race.state !== 'racing') return race;
  race.time += dt;
  const p = race.player, L = race.track.length;
  const cars = () => [p, ...race.rivals, ...race.traffic, ...race.police];
  for (const c of cars()) c.hitFor = Math.max(0, c.hitFor - dt);

  const before = race.traffic.map(t => gap(race, t.s, p.s));
  drivePlayer(race, input, dt);
  race.rivals.forEach(r => driveRival(race, r, dt));
  race.traffic.forEach(t => driveTraffic(race, t, dt));
  managePolice(race, dt);
  race.police.forEach(c => drivePolice(race, c, dt));

  const all = cars();
  for (let i = 0; i < all.length; i++) {
    for (let j = i + 1; j < all.length; j++) {
      if (all[i].kind === 'traffic' && all[j].kind === 'traffic') continue;
      collide(race, all[i], all[j]);
    }
  }
  all.forEach(c => walls(race, c));

  race.traffic.forEach((t, i) => {
    const now = gap(race, t.s, p.s);
    if (before[i] > 0 && now <= 0 && before[i] < 20 && Math.abs(t.d - p.d) < 3.8 && p.v - t.v > 12 && t.hitFor === 0) {
      race.nearMisses += 1;
      p.nitro = Math.min(1, p.nitro + 0.14);
      race.events.push({ type: 'nearmiss' });
    }
  });

  const pinned = p.v < 15 && race.police.some(c => !c.stopped && Math.abs(gap(race, c.s, p.s)) < 13 && Math.abs(c.d - p.d) < 7);
  race.capture = clamp(race.capture + (pinned ? dt / 3 : -dt / 1.4), 0, 1);

  for (const r of race.rivals) if (r.finishTime === null && r.s >= L * race.def.laps) r.finishTime = race.time;
  const lap = clamp(Math.floor(Math.max(0, p.s) / L) + 1, 1, race.def.laps);
  if (lap > race.lap) { race.lap = lap; race.events.push({ type: 'lap' }); }
  race.place = 1 + race.rivals.filter(r => r.finishTime !== null || r.s > p.s).length;

  if (p.s >= L * race.def.laps) { race.state = 'finished'; race.events.push({ type: 'finish' }); }
  else if (race.capture >= 1) { race.state = 'caught'; race.events.push({ type: 'caught' }); }
  return race;
}

export function reward(race) {
  const prize = race.state === 'finished' ? [1000, 600, 350, 150][race.place - 1] : 0;
  return { prize, nearMiss: race.nearMisses * 10, police: race.policeStopped * 120, total: prize + race.nearMisses * 10 + race.policeStopped * 120 };
}
