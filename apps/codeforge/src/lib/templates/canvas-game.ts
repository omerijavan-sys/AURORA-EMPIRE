import type { Template } from "./types.ts";

export const canvasGame: Template = {
  id: "canvas-game",
  name: "HTML5 Canvas Mini-Game",
  blurb: "Ember Drift: steer a spark, grab gold embers, dodge shards. Keys or touch.",
  runtime: "web",
  accent: "from-gold to-crimson",
  open: "game.js",
  files: [
    {
      path: "index.html",
      content: `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1, user-scalable=no" />
    <title>Ember Drift</title>
    <link rel="stylesheet" href="style.css" />
  </head>
  <body>
    <canvas id="game"></canvas>
    <div id="hud"><span id="score">0</span><span id="best">Best 0</span></div>
    <div id="banner">Tap or press Space to start</div>
    <script src="game.js"></script>
  </body>
</html>
`,
    },
    {
      path: "style.css",
      content: `html, body { margin: 0; height: 100%; background: #050505; overflow: hidden; touch-action: none; }
canvas { display: block; width: 100vw; height: 100vh; }
#hud {
  position: fixed; top: 12px; left: 12px; right: 12px;
  display: flex; justify-content: space-between;
  font: 600 18px/1 system-ui, sans-serif; color: #fde68a;
  text-shadow: 0 0 12px rgba(245, 158, 11, 0.6);
  pointer-events: none;
}
#best { color: #a1a1aa; font-weight: 500; text-shadow: none; }
#banner {
  position: fixed; left: 50%; top: 50%; transform: translate(-50%, -50%);
  padding: 14px 22px; border-radius: 16px;
  background: rgba(255, 255, 255, 0.06); border: 1px solid rgba(255, 255, 255, 0.12);
  backdrop-filter: blur(16px); color: white; font: 500 16px system-ui, sans-serif;
}
`,
    },
    {
      path: "game.js",
      content: `// Ember Drift: collect gold embers, avoid crimson shards. Arrow keys / WASD, or drag on touch screens.
const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const scoreEl = document.getElementById("score");
const bestEl = document.getElementById("best");
const banner = document.getElementById("banner");

let W = 0, H = 0;
function resize() {
  const dpr = window.devicePixelRatio || 1;
  W = innerWidth; H = innerHeight;
  canvas.width = W * dpr; canvas.height = H * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
addEventListener("resize", resize);
resize();

const keys = new Set();
addEventListener("keydown", (e) => { keys.add(e.key.toLowerCase()); if (e.key === " ") start(); });
addEventListener("keyup", (e) => keys.delete(e.key.toLowerCase()));
let pointer = null;
canvas.addEventListener("pointerdown", (e) => { pointer = { x: e.clientX, y: e.clientY }; start(); });
canvas.addEventListener("pointermove", (e) => { if (pointer) pointer = { x: e.clientX, y: e.clientY }; });
addEventListener("pointerup", () => (pointer = null));
banner.addEventListener("click", start);

let best = Number(localStorage.getItem("ember-best") || 0);
bestEl.textContent = "Best " + best;

let player, embers, shards, particles, score, running = false, last = 0, spawn = 0;

function start() {
  if (running) return;
  player = { x: W / 2, y: H / 2, vx: 0, vy: 0, r: 10 };
  embers = []; shards = []; particles = [];
  score = 0; spawn = 0; running = true;
  banner.style.display = "none";
  scoreEl.textContent = "0";
  console.log("Game started");
}

function gameOver() {
  running = false;
  if (score > best) { best = score; localStorage.setItem("ember-best", String(best)); }
  bestEl.textContent = "Best " + best;
  banner.textContent = "Score " + score + " · tap or Space to retry";
  banner.style.display = "block";
  console.log("Game over with", score, "points");
}

function burst(x, y, color) {
  for (let i = 0; i < 14; i++) {
    const a = Math.random() * Math.PI * 2, s = 1 + Math.random() * 3;
    particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 1, color });
  }
}

function update(dt) {
  const accel = 0.9 * dt;
  if (keys.has("arrowleft") || keys.has("a")) player.vx -= accel;
  if (keys.has("arrowright") || keys.has("d")) player.vx += accel;
  if (keys.has("arrowup") || keys.has("w")) player.vy -= accel;
  if (keys.has("arrowdown") || keys.has("s")) player.vy += accel;
  if (pointer) { player.vx += (pointer.x - player.x) * 0.004 * dt; player.vy += (pointer.y - player.y) * 0.004 * dt; }
  player.vx *= 0.92; player.vy *= 0.92;
  player.x = Math.max(player.r, Math.min(W - player.r, player.x + player.vx * dt));
  player.y = Math.max(player.r, Math.min(H - player.r, player.y + player.vy * dt));

  spawn -= dt;
  if (spawn <= 0) {
    spawn = Math.max(14, 40 - score * 0.6);
    embers.push({ x: Math.random() * W, y: -10, v: 1 + Math.random() * 1.5, r: 7 });
    if (Math.random() < 0.5 + score * 0.01) shards.push({ x: Math.random() * W, y: -20, v: 2 + Math.random() * (2 + score * 0.05), r: 9, spin: Math.random() * 6 });
  }
  for (const e of embers) e.y += e.v * dt;
  for (const s of shards) { s.y += s.v * dt; s.spin += 0.05 * dt; }

  embers = embers.filter((e) => {
    if (Math.hypot(e.x - player.x, e.y - player.y) < e.r + player.r) { score++; scoreEl.textContent = score; burst(e.x, e.y, "#f59e0b"); return false; }
    return e.y < H + 20;
  });
  for (const s of shards) if (Math.hypot(s.x - player.x, s.y - player.y) < s.r + player.r - 3) { burst(player.x, player.y, "#ef4444"); gameOver(); break; }
  shards = shards.filter((s) => s.y < H + 30);
  for (const p of particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.life -= 0.03 * dt; }
  particles = particles.filter((p) => p.life > 0);
}

function glow(x, y, r, color) {
  ctx.shadowBlur = 20; ctx.shadowColor = color; ctx.fillStyle = color;
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  ctx.shadowBlur = 0;
}

function draw() {
  ctx.fillStyle = "rgba(5,5,5,0.35)";
  ctx.fillRect(0, 0, W, H);
  if (!player) return;
  for (const e of embers) glow(e.x, e.y, e.r, "#f59e0b");
  for (const s of shards) {
    ctx.save(); ctx.translate(s.x, s.y); ctx.rotate(s.spin);
    ctx.shadowBlur = 18; ctx.shadowColor = "#ef4444"; ctx.fillStyle = "#ef4444";
    ctx.beginPath(); ctx.moveTo(0, -s.r * 1.4); ctx.lineTo(s.r, 0); ctx.lineTo(0, s.r * 1.4); ctx.lineTo(-s.r, 0); ctx.closePath(); ctx.fill();
    ctx.restore();
  }
  for (const p of particles) { ctx.globalAlpha = p.life; glow(p.x, p.y, 2.5, p.color); }
  ctx.globalAlpha = 1;
  if (running) glow(player.x, player.y, player.r, "#fff7ed");
}

function frame(t) {
  const dt = Math.min(3, (t - last) / 16.67 || 1);
  last = t;
  if (running) update(dt);
  draw();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
`,
    },
  ],
};
