// Fill-ins for older Android System WebViews (Chrome 80+): without them the track and car pickers stopped working.
import '../../../compat.js';
import * as THREE from 'three';
import { CARS, TRACKS, createRace, step, gap, reward, buildTrack } from './sim.js';
import { buildWorld, buildCar } from './scene.js';
import { createAudio } from './audio.js';

const $ = id => document.getElementById(id);
const audio = createAudio();
const KEY = 'aurora-chase';

// ---------- saved progress ----------
const fresh = { cash: 0, cars: ['savanna'], car: 'savanna', unlocked: 1, track: 0, best: {}, muted: false };
let save = { ...fresh };
try { save = { ...fresh, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { /* start fresh */ }
const store = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch { /* storage unavailable */ } };
audio.setMuted(save.muted);

// ---------- graphics ----------
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: true, powerPreference: 'high-performance' });
} catch (error) {
  $('nogl').hidden = false;
  throw error;
}
const camera = new THREE.PerspectiveCamera(66, 2, 0.3, 2000);
let world = null, race = null, meshes = new Map(), shake = 0, mode = 'menu', menuAngle = 0;

function resize() {
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

function disposeWorld() {
  if (!world) return;
  world.scene.traverse(o => {
    if (o.isInstancedMesh) o.dispose();
    for (const m of [].concat(o.material || [])) { if (m.map) m.map.dispose(); m.dispose(); }
  });
  world = null;
  meshes = new Map();
}

function load(trackIndex) {
  disposeWorld();
  race = createRace({ trackIndex, carId: save.car, seed: (Date.now() % 100000) + 1 });
  world = buildWorld(race.def.id, race.track);
  world.night = race.def.id === 'nairobi';
  placeCars(0);
}

function meshFor(c) {
  let m = meshes.get(c);
  if (!m) {
    const color = c.kind === 'player' ? c.car.color : c.kind === 'police' ? 0xf4f6fb : c.color;
    const shape = c.kind === 'police' ? 'police' : c.kind === 'player' ? 'player' : c.kind === 'traffic' && c.color % 2 ? 'van' : 'sport';
    m = buildCar(color, shape, world.night);
    world.scene.add(m);
    meshes.set(c, m);
  }
  return m;
}

function placeCars(time) {
  const all = [race.player, ...race.rivals, ...race.traffic, ...race.police];
  for (const c of all) {
    const m = meshFor(c), p = race.track.at(c.s, c.d);
    m.position.set(p.x, 0, p.z);
    const slide = c.kind === 'player' && c.drifting ? c.steer * 0.34 : 0;
    m.rotation.y = -(p.heading + c.h + slide);
    if (c.kind === 'player') {
      m.userData.body.rotation.z = -c.steer * Math.min(1, c.v / 40) * 0.05;
      for (const f of m.userData.flames) {
        f.visible = c.boosting;
        f.scale.z = 0.8 + Math.random() * 0.6;
      }
    }
    if (c.kind === 'police') {
      const red = !c.stopped && time % 0.36 < 0.18;
      m.userData.red.visible = red;
      m.userData.blue.visible = !c.stopped && !red;
      m.userData.halo.visible = !c.stopped;
      m.userData.halo.material.color.set(red ? 0xff1f35 : 0x2a6bff);
    }
  }
  for (const [c, m] of meshes) {
    if (!all.includes(c)) { world.scene.remove(m); meshes.delete(c); }
  }
}

const look = new THREE.Vector3(), eye = new THREE.Vector3();
function aimCamera(dt, snap) {
  const p = race.player;
  if (mode === 'menu') {
    menuAngle += dt * 0.25;
    const c = race.track.at(p.s, p.d), a = menuAngle - c.heading;
    // The car sits to the right so the menu does not cover it.
    camera.position.set(c.x + Math.sin(a) * 10, 3.1, c.z + Math.cos(a) * 10);
    const aside = camera.aspect > 1.2 ? Math.min(5.2, camera.aspect * 2.3) : 0;
    camera.lookAt(c.x - Math.cos(a) * aside, 0.7, c.z + Math.sin(a) * aside);
    camera.fov = 55;
  } else {
    const c = race.track.at(p.s, p.d), yaw = c.heading + p.h * 0.35;
    const fx = -Math.sin(yaw), fz = Math.cos(yaw);
    const back = 8.2 + (p.v / p.car.top) * 0.8;
    eye.set(c.x - fx * back, 3.5, c.z - fz * back);
    const t = snap ? 1 : 1 - Math.exp(-dt * 12);
    camera.position.lerp(eye, t);
    look.set(c.x + fx * 9, 0.9, c.z + fz * 9);
    camera.lookAt(look);
    const fov = 64 + (p.v / p.car.top) * 8 + (p.boosting ? 14 : 0);
    camera.fov += (fov - camera.fov) * Math.min(1, dt * 6);
    if (shake > 0.01) {
      camera.position.x += (Math.random() - 0.5) * shake;
      camera.position.y += (Math.random() - 0.5) * shake;
      shake *= Math.exp(-dt * 9);
    }
  }
  camera.updateProjectionMatrix();
  world.sky.position.copy(camera.position);
}

// ---------- controls ----------
const keys = new Set(), touches = new Map();
const held = name => keys.has(name) || [...touches.values()].includes(name);
const readInput = () => ({ steer: (held('right') ? 1 : 0) - (held('left') ? 1 : 0), brake: held('brake'), nitro: held('nitro') });
const padAt = e => document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-pad]')?.dataset.pad || '';
const showPads = () => document.querySelectorAll('[data-pad]').forEach(b => b.classList.toggle('down', held(b.dataset.pad)));
const controls = $('controls');
controls.addEventListener('pointerdown', e => { e.preventDefault(); audio.start(); touches.set(e.pointerId, padAt(e)); showPads(); });
window.addEventListener('pointermove', e => { if (touches.has(e.pointerId)) { touches.set(e.pointerId, padAt(e)); showPads(); } });
for (const type of ['pointerup', 'pointercancel']) window.addEventListener(type, e => { touches.delete(e.pointerId); showPads(); });
window.addEventListener('contextmenu', e => e.preventDefault());
const KEYS = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowDown: 'brake', KeyS: 'brake', Space: 'nitro', ArrowUp: 'nitro', KeyW: 'nitro' };
window.addEventListener('keydown', e => {
  if (e.code === 'Escape') window.gameBack();
  else if (KEYS[e.code] && mode === 'race') { e.preventDefault(); keys.add(KEYS[e.code]); showPads(); }
});
window.addEventListener('keyup', e => { keys.delete(KEYS[e.code]); showPads(); });
const release = () => { keys.clear(); touches.clear(); showPads(); };

// ---------- screens ----------
function show(next) {
  mode = next;
  $('menu').hidden = next !== 'menu';
  $('hud').hidden = next !== 'race' && next !== 'pause';
  controls.hidden = next !== 'race';
  $('pause').hidden = next !== 'pause';
  $('results').hidden = next !== 'results';
  if (next !== 'race') { release(); audio.update(false, 0, 0, false, 0); }
}

const km = v => Math.round(v * 3.6);
const clock = t => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;

function renderMenu() {
  $('cash').textContent = save.cash.toLocaleString('en-KE');
  $('tracks').replaceChildren(...TRACKS.map((t, i) => {
    const b = document.createElement('button');
    const locked = i >= save.unlocked;
    b.className = 'card';
    b.disabled = locked;
    b.setAttribute('aria-pressed', String(i === save.track));
    const best = save.best[t.id];
    b.innerHTML = `<strong>${t.name}</strong><span>${locked ? 'Finish 1st or 2nd on the track before' : best ? `Best ${clock(best)}` : t.blurb}</span>`;
    b.onclick = () => { save.track = i; store(); load(i); renderMenu(); };
    return b;
  }));
  $('cars').replaceChildren(...CARS.map(c => {
    const b = document.createElement('button');
    const owned = save.cars.includes(c.id);
    b.className = 'card';
    b.disabled = !owned && save.cash < c.price;
    b.setAttribute('aria-pressed', String(c.id === save.car));
    b.innerHTML = `<strong>${c.name}</strong><span>${owned ? `${km(c.top)} km/h` : `Buy for ${c.price.toLocaleString('en-KE')}`}</span>`;
    b.onclick = () => {
      if (!save.cars.includes(c.id)) { save.cash -= c.price; save.cars.push(c.id); audio.start(); audio.blip(880, 0.25, 0.08); }
      save.car = c.id;
      store();
      load(save.track);
      renderMenu();
    };
    return b;
  }));
  $('sound').textContent = save.muted ? 'Sound off' : 'Sound on';
}

function toMenu() {
  load(save.track);
  renderMenu();
  show('menu');
}

function startRace() {
  audio.start();
  load(save.track);
  show('race');
  aimCamera(0, true);
  banner('3', 1000);
  drawMapBase();
  updateHud();
}

// A new Primegram X post with the result already written. It is copied too, as a spare.
let brag = '';
async function copy(text) {
  if (window.ChaseNative) return window.ChaseNative.copy(text);
  try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
}
async function post() {
  await copy(brag);
  $('posted').querySelector('a').href = `https://primegramx.co.ke/create?text=${encodeURIComponent(brag)}`;
  $('posted').querySelector('span').textContent = 'Your post is ready in Primegram X.';
  $('posted').hidden = false;
  $('posted').scrollIntoView({ block: 'nearest' });
}

let bannerTimer = 0;
function banner(text, ms = 1400) {
  const el = $('banner');
  el.textContent = text;
  el.classList.add('on');
  clearTimeout(bannerTimer);
  bannerTimer = setTimeout(() => el.classList.remove('on'), ms);
}

function finish() {
  const r = reward(race), won = race.state === 'finished';
  save.cash += r.total;
  const id = race.def.id;
  let unlocked = '';
  if (won) {
    if (!save.best[id] || race.time < save.best[id]) save.best[id] = race.time;
    if (race.place <= 2 && save.unlocked === race.trackIndex + 1 && save.unlocked < TRACKS.length) {
      unlocked = `${TRACKS[save.unlocked].name} is now open.`;
      save.unlocked += 1;
      save.track = save.unlocked - 1;
    }
  }
  store();
  $('result-title').textContent = won ? ['You won', 'Second place', 'Third place', 'Fourth place'][race.place - 1] : 'Caught by the police';
  $('result-text').textContent = unlocked || (won ? `Finished in ${clock(race.time)}.` : 'Keep your speed up when police are close, and use nitro to pull away.');
  $('result-prize').textContent = r.prize;
  $('result-near').textContent = r.nearMiss;
  $('result-police').textContent = r.police;
  $('result-total').textContent = r.total;
  brag = won
    ? `I finished ${['1st', '2nd', '3rd', '4th'][race.place - 1]} on ${race.def.name} in ${clock(race.time)} in Aurora Chase. Can you beat that?`
    : `The police caught me on ${race.def.name} in Aurora Chase. Can you get away?`;
  $('posted').hidden = true;
  show('results');
}

// ---------- race display ----------
const map = $('map'), mapBase = document.createElement('canvas');
let mapFit = null;
function drawMapBase() {
  const t = race.track;
  const minX = Math.min(...t.xs), maxX = Math.max(...t.xs), minZ = Math.min(...t.zs), maxZ = Math.max(...t.zs);
  const scale = 140 / Math.max(maxX - minX, maxZ - minZ);
  // x is mirrored so that a right turn on the road is a right turn on the map.
  mapFit = (x, z) => [80 - (x - (minX + maxX) / 2) * scale, 80 - (z - (minZ + maxZ) / 2) * scale];
  mapBase.width = mapBase.height = 160;
  const g = mapBase.getContext('2d');
  g.strokeStyle = 'rgba(255,255,255,.65)';
  g.lineWidth = 5;
  g.lineJoin = 'round';
  g.beginPath();
  for (let i = 0; i <= t.n; i += 4) g[i ? 'lineTo' : 'moveTo'](...mapFit(t.xs[i % t.n], t.zs[i % t.n]));
  g.closePath();
  g.stroke();
}
function drawMap() {
  const g = map.getContext('2d');
  g.clearRect(0, 0, 160, 160);
  g.drawImage(mapBase, 0, 0);
  const dot = (c, color, r) => {
    const p = race.track.at(c.s, 0), [x, y] = mapFit(p.x, p.z);
    g.fillStyle = color;
    g.beginPath();
    g.arc(x, y, r, 0, 7);
    g.fill();
  };
  race.rivals.forEach(r => dot(r, `#${r.color.toString(16).padStart(6, '0')}`, 5));
  race.police.filter(c => !c.stopped).forEach(c => dot(c, '#4d7dff', 5));
  dot(race.player, '#fbbf24', 7);
}

function updateHud() {
  const p = race.player;
  $('place').textContent = race.place;
  $('lap').textContent = `Lap ${race.lap} of ${race.def.laps}`;
  $('time').textContent = clock(race.time);
  $('speed').textContent = km(p.v);
  $('nitro').style.transform = `scaleX(${p.nitro})`;
  $('capture').hidden = race.capture < 0.02;
  $('capture-bar').style.transform = `scaleX(${race.capture})`;
  const near = race.police.filter(c => !c.stopped).map(c => gap(race, p.s, c.s)).filter(d => d > 0 && d < 120);
  $('behind').hidden = !near.length;
  if (near.length) $('behind').textContent = `Police ${Math.round(Math.min(...near))} m behind`;
  drawMap();
}

function react(e) {
  if (e.type === 'tick') { banner(String(Math.ceil(race.countdown)), 900); audio.blip(440, 0.15, 0.08); }
  if (e.type === 'go') { banner('Go', 900); audio.blip(880, 0.4, 0.1); }
  if (e.type === 'hit') { shake = Math.min(0.7, 0.15 + e.force * 0.03); audio.thud(0.35); }
  if (e.type === 'wall') { shake = Math.min(0.5, 0.1 + e.force * 0.03); audio.thud(0.2); }
  if (e.type === 'nearmiss') { banner('Close pass +nitro', 800); audio.blip(1320, 0.12, 0.05, 'sine'); }
  if (e.type === 'police') banner('Police on your tail');
  if (e.type === 'policeStopped') { banner('Police car stopped'); audio.thud(0.4); }
  if (e.type === 'lap') banner(race.lap === race.def.laps ? 'Final lap' : `Lap ${race.lap}`);
}

let ending = 0;
function advance(dt, input) {
  step(race, input, dt);
  race.events.forEach(react);
  if ((race.state === 'finished' || race.state === 'caught') && !ending) {
    ending = 1;
    banner(race.state === 'finished' ? 'Finish' : 'Caught', 1500);
  }
  if (ending) {
    ending += dt;
    if (ending > 2.6) { ending = 0; finish(); }
  }
}

let last = performance.now(), saved = 0;
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (mode === 'race') {
    saved += dt;
    // Fixed steps keep the handling the same on fast and slow phones.
    while (saved >= 1 / 60 && mode === 'race') { advance(1 / 60, readInput()); saved -= 1 / 60; }
    if (mode === 'race') {
      updateHud();
      const p = race.player;
      const closest = Math.min(999, ...race.police.filter(c => !c.stopped).map(c => Math.abs(gap(race, p.s, c.s))));
      audio.update(true, Math.min(1, p.v / p.car.top), Math.max(0, 1 - closest / 110), p.boosting, now / 1000);
    }
  }
  if (mode !== 'pause') {
    placeCars(now / 1000);
    aimCamera(dt);
  }
  renderer.render(world.scene, camera);
  requestAnimationFrame(frame);
}

// ---------- buttons ----------
$('start').onclick = () => { ending = 0; startRace(); };
$('again').onclick = () => { ending = 0; startRace(); };
$('home').onclick = toMenu;
$('post').onclick = post;
$('pause-button').onclick = () => show('pause');
$('resume').onclick = () => { last = performance.now(); show('race'); };
$('restart').onclick = () => { ending = 0; startRace(); };
$('quit').onclick = () => { ending = 0; toMenu(); };
$('sound').onclick = () => { save.muted = !save.muted; store(); audio.start(); audio.setMuted(save.muted); renderMenu(); };
// Called by the Android back button. Returns false when the app should close.
window.gameBack = () => {
  if (mode === 'race') { show('pause'); return true; }
  if (mode === 'pause') { show('race'); return true; }
  if (mode === 'results') { toMenu(); return true; }
  return false;
};
window.gamePause = () => { if (mode === 'race') show('pause'); };
document.addEventListener('visibilitychange', () => { if (document.hidden) window.gamePause(); });

if (save.track >= save.unlocked) save.track = 0;
toMenu();
requestAnimationFrame(frame);

// Lets the automated tests drive the game faster than real time.
window.chase = {
  get race() { return race; },
  get mode() { return mode; },
  get info() { return renderer.info.render; },
  advance(seconds, input) { for (let i = 0; i < seconds * 60 && mode === 'race'; i++) advance(1 / 60, typeof input === 'function' ? input(race) : input || {}); if (mode === 'race') updateHud(); placeCars(0); aimCamera(1, true); },
  buildTrack,
};
