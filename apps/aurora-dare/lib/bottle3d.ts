// A real three-dimensional bottle lying on a round table, drawn on a plain canvas.
// The bottle is a shape turned around its own length; each small face is rotated to where the spin has it,
// lit, projected through a tilted camera and painted from the farthest to the nearest.

type Vec = [number, number, number];

const TILT = (54 * Math.PI) / 180;
const SIN = Math.sin(TILT);
const COS = Math.cos(TILT);
const DISTANCE = 8.2;
export const TABLE_RADIUS = 2.05;

/** [distance along the bottle from its middle, radius, which material]. The neck points to the far end. */
const PROFILE: [number, number, Material][] = [
  [-1.3, 0.001, "glass"],
  [-1.3, 0.3, "glass"],
  [-1.26, 0.37, "glass"],
  [-1.17, 0.4, "glass"],
  [-0.98, 0.395, "glass"],
  [-0.72, 0.395, "label"],
  [-0.4, 0.395, "label"],
  [-0.08, 0.395, "label"],
  [0.14, 0.39, "glass"],
  [0.3, 0.355, "glass"],
  [0.45, 0.28, "glass"],
  [0.58, 0.2, "glass"],
  [0.72, 0.155, "glass"],
  [0.92, 0.14, "glass"],
  [1.1, 0.14, "band"],
  [1.17, 0.172, "band"],
  [1.21, 0.15, "cap"],
  [1.23, 0.178, "cap"],
  [1.42, 0.172, "cap"],
  [1.44, 0.001, "cap"],
];

type Material = "glass" | "label" | "band" | "cap";

const COLOURS: Record<Material, Vec> = {
  glass: [0, 168, 84],
  label: [255, 45, 85],
  band: [0, 150, 76],
  cap: [255, 205, 0],
};

const SIDES = 32;
const REST = 0.4;

const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: Vec): Vec => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

const KEY = unit([-0.45, 0.85, 0.35]);
const PINK_SIDE = unit([-1, 0.15, -0.2]);
const VIOLET_SIDE = unit([1, 0.1, -0.35]);
const EYE: Vec = [0, DISTANCE * SIN, DISTANCE * COS];

export interface View {
  width: number;
  height: number;
  focal: number;
  cx: number;
  cy: number;
}

/** Fits the whole table, and the room round it for names, into a canvas of this size. */
export function viewFor(width: number, height: number): View {
  const focal = ((Math.min(width, height * 1.08) * 0.4) / TABLE_RADIUS) * DISTANCE;
  return { width, height, focal, cx: width / 2, cy: height / 2 + height * 0.012 };
}

/** Where a point on or above the table lands on the canvas, and how far away it is. */
export function project(view: View, x: number, y: number, z: number): [number, number, number] {
  const ry = y - EYE[1];
  const rz = z - EYE[2];
  const up = ry * COS - rz * SIN;
  const depth = -ry * SIN - rz * COS;
  const scale = view.focal / depth;
  return [view.cx + x * scale, view.cy - up * scale, depth];
}

/** A point on the table's edge, [degrees] clockwise from the far side. */
export function onTable(view: View, degrees: number, radius = TABLE_RADIUS): [number, number] {
  const a = (degrees * Math.PI) / 180;
  const [x, y] = project(view, Math.sin(a) * radius, 0, -Math.cos(a) * radius);
  return [x, y];
}

/** Traces part of a circle on the table. With [join] it carries on from wherever the path already is. */
function ring(context: CanvasRenderingContext2D, view: View, radius: number, from = 0, to = 360, join = false) {
  const steps = Math.max(2, Math.ceil((to - from) / 6));
  for (let i = 0; i <= steps; i++) {
    const [x, y] = onTable(view, from + ((to - from) * i) / steps, radius);
    if (i === 0 && !join) context.moveTo(x, y);
    else context.lineTo(x, y);
  }
}

export interface TableLook {
  colours: string[];
  /** The player the neck is passing, or has chosen. */
  lit: number | null;
  /** True once the bottle has stopped. */
  chosen: boolean;
  /** Counts up while idle or spinning, to move the rim lights. */
  time: number;
}

export function drawTable(context: CanvasRenderingContext2D, view: View, look: TableLook) {
  const count = look.colours.length;
  // The table's thickness: the same circle again, a little lower.
  context.beginPath();
  for (let i = 0; i <= 60; i++) {
    const a = (i * 6 * Math.PI) / 180;
    const [x, y] = project(view, Math.sin(a) * TABLE_RADIUS, -0.28, -Math.cos(a) * TABLE_RADIUS);
    if (i === 0) context.moveTo(x, y);
    else context.lineTo(x, y);
  }
  context.fillStyle = "#2a0f55";
  context.fill();

  context.beginPath();
  ring(context, view, TABLE_RADIUS);
  const [mx, my] = project(view, 0, 0, 0);
  const felt = context.createRadialGradient(mx, my, 0, mx, my, view.width * 0.46);
  felt.addColorStop(0, "#2b1a45");
  felt.addColorStop(1, "#130b20");
  context.fillStyle = felt;
  context.fill();

  // One wedge a player, in their colour.
  for (let i = 0; i < count; i++) {
    const sector = 360 / count;
    const from = i * sector - sector / 2;
    const lit = look.lit === i;
    context.beginPath();
    context.moveTo(mx, my);
    ring(context, view, TABLE_RADIUS * 0.985, from, from + sector, true);
    context.closePath();
    context.globalAlpha = lit ? (look.chosen ? 0.82 : 0.55) : look.chosen ? 0.05 : 0.14;
    context.fillStyle = look.colours[i];
    context.fill();
    context.globalAlpha = 1;
    context.beginPath();
    context.moveTo(mx, my);
    const [ex, ey] = onTable(view, from, TABLE_RADIUS * 0.985);
    context.lineTo(ex, ey);
    context.strokeStyle = "rgba(255,255,255,0.12)";
    context.lineWidth = 1;
    context.stroke();
  }

  context.beginPath();
  ring(context, view, TABLE_RADIUS);
  context.strokeStyle = "#FF2D55";
  context.lineWidth = Math.max(3, view.width * 0.012);
  context.stroke();

  // Bulbs chasing round the rim.
  const bulbs = 28;
  const step = Math.floor(look.time * (look.chosen ? 9 : 4));
  for (let i = 0; i < bulbs; i++) {
    const [x, y] = onTable(view, (i * 360) / bulbs, TABLE_RADIUS);
    const bright = (i + step) % (look.chosen ? 2 : 4) === 0;
    context.beginPath();
    context.arc(x, y, view.width * (bright ? 0.0095 : 0.006), 0, Math.PI * 2);
    context.fillStyle = bright ? "#FFD700" : "#8a6d1f";
    context.fill();
  }
}

/** The streak the neck leaves behind while it moves fast. [speed] is in degrees a second. */
export function drawTrail(context: CanvasRenderingContext2D, view: View, angle: number, speed: number) {
  const length = Math.min(150, Math.abs(speed) * 0.11);
  if (length < 6) return;
  const direction = speed > 0 ? -1 : 1;
  const parts = 7;
  context.lineCap = "round";
  for (const radius of [1.34, 1.02]) {
    for (let i = 0; i < parts; i++) {
      const a = angle + direction * (length * i) / parts;
      const b = angle + direction * (length * (i + 1)) / parts;
      context.beginPath();
      ring(context, view, radius, Math.min(a, b), Math.max(a, b));
      context.strokeStyle = radius > 1.2 ? "#FFD700" : "#FF2D55";
      context.globalAlpha = 0.5 * (1 - i / parts) * Math.min(1, Math.abs(speed) / 700);
      context.lineWidth = view.width * 0.016 * (1 - i / (parts + 1));
      context.stroke();
    }
  }
  context.globalAlpha = 1;
}

interface Face {
  points: number[];
  depth: number;
  fill: string;
}

const channel = (v: number) => Math.round(Math.max(0, Math.min(255, v)));

function shade(material: Material, normal: Vec, toEye: Vec): string {
  const base = COLOURS[material];
  const light = Math.max(0, dot(normal, KEY));
  const half = unit([KEY[0] + toEye[0], KEY[1] + toEye[1], KEY[2] + toEye[2]]);
  const glossy = material === "label" ? 14 : 48;
  const spark = Math.pow(Math.max(0, dot(normal, half)), glossy) * (material === "label" ? 0.3 : 1);
  const edge = Math.pow(1 - Math.max(0, dot(normal, toEye)), 2.2);
  const pink = Math.max(0, dot(normal, PINK_SIDE)) * edge * 1.1;
  const violet = Math.max(0, dot(normal, VIOLET_SIDE)) * edge * 1.2;
  // A second, thinner streak of light makes the surface read as glass.
  const streak = material === "label" ? 0 : Math.pow(Math.max(0, dot(normal, unit([0.55, 0.7, 0.45]))), 90) * 0.55;
  const k = 0.3 + 0.75 * light;
  const white = 255 * Math.min(1, spark * 0.9 + streak);
  return `rgb(${channel(base[0] * k + white + 255 * pink + 124 * violet)},${channel(base[1] * k + white + 45 * pink + 58 * violet)},${channel(base[2] * k + white + 85 * pink + 237 * violet)})`;
}

/** Draws the bottle with its neck pointing [degrees] clockwise from the far side, lifted a little when [lift] > 0. */
export function drawBottle(context: CanvasRenderingContext2D, view: View, degrees: number, lift = 0) {
  const a = (degrees * Math.PI) / 180;
  const along: Vec = [Math.sin(a), 0, -Math.cos(a)];
  const across: Vec = [Math.cos(a), 0, Math.sin(a)];
  const height = REST + lift;

  // The shadow falls away from the main light.
  for (const [grow, alpha] of [[1.32, 0.12], [1.13, 0.16], [0.96, 0.24]] as const) {
    context.beginPath();
    const side = (sign: number, index: number) => {
      const [s, r] = PROFILE[index];
      const x = along[0] * s + across[0] * r * grow * sign + 0.18 + lift * 0.4;
      const z = along[2] * s + across[2] * r * grow * sign + 0.12;
      return project(view, x, 0.002, z);
    };
    for (let i = 0; i < PROFILE.length; i++) {
      const [x, y] = side(1, i);
      if (i === 0) context.moveTo(x, y);
      else context.lineTo(x, y);
    }
    for (let i = PROFILE.length - 1; i >= 0; i--) {
      const [x, y] = side(-1, i);
      context.lineTo(x, y);
    }
    context.closePath();
    context.fillStyle = `rgba(0,0,0,${alpha})`;
    context.fill();
  }

  const rings: { screen: [number, number, number][]; world: Vec[] }[] = PROFILE.map(([s, r]) => {
    const screen: [number, number, number][] = [];
    const world: Vec[] = [];
    for (let j = 0; j <= SIDES; j++) {
      const turn = (j / SIDES) * Math.PI * 2;
      const c = Math.cos(turn) * r;
      const u = Math.sin(turn) * r;
      const p: Vec = [along[0] * s + across[0] * c, height + u, along[2] * s + across[2] * c];
      world.push(p);
      screen.push(project(view, p[0], p[1], p[2]));
    }
    return { screen, world };
  });

  const faces: Face[] = [];
  for (let i = 0; i < PROFILE.length - 1; i++) {
    const [s0, r0] = PROFILE[i];
    const [s1, r1, material] = PROFILE[i + 1];
    // The slope of the outline tips the surface towards one end or the other.
    const ds = s1 - s0;
    const dr = r1 - r0;
    const length = Math.hypot(ds, dr) || 1;
    const outward = ds / length;
    const tip = -dr / length;
    // The two flat ends are single discs.
    const end = i === 0 ? 1 : i === PROFILE.length - 2 ? i : null;
    if (end !== null) {
      const sign = i === 0 ? -1 : 1;
      const normal: Vec = [along[0] * sign, 0, along[2] * sign];
      const at = PROFILE[end][0];
      const toEye = unit([EYE[0] - along[0] * at, EYE[1] - height, EYE[2] - along[2] * at]);
      if (dot(normal, toEye) > 0) {
        const outline = rings[end].screen.slice(0, SIDES);
        faces.push({
          points: outline.flatMap(([x, y]) => [x, y]),
          // A disc facing us is in front of everything else at its end.
          depth: Math.min(...outline.map((p) => p[2])),
          fill: shade(i === 0 ? "glass" : material, normal, toEye),
        });
      }
      continue;
    }
    for (let j = 0; j < SIDES; j++) {
      const turn = ((j + 0.5) / SIDES) * Math.PI * 2;
      const c = Math.cos(turn) * outward;
      const u = Math.sin(turn) * outward;
      const normal: Vec = [along[0] * tip + across[0] * c, u, along[2] * tip + across[2] * c];
      const q = [rings[i].screen[j], rings[i].screen[j + 1], rings[i + 1].screen[j + 1], rings[i + 1].screen[j]];
      const centre = rings[i].world[j];
      const far = rings[i + 1].world[j + 1];
      const middle: Vec = [(centre[0] + far[0]) / 2, (centre[1] + far[1]) / 2, (centre[2] + far[2]) / 2];
      const toEye = unit([EYE[0] - middle[0], EYE[1] - middle[1], EYE[2] - middle[2]]);
      if (dot(normal, toEye) < -0.05) continue;
      faces.push({
        points: q.flatMap(([x, y]) => [x, y]),
        depth: (q[0][2] + q[1][2] + q[2][2] + q[3][2]) / 4,
        fill: shade(material, normal, toEye),
      });
    }
  }
  faces.sort((x, y) => y.depth - x.depth);
  context.lineJoin = "round";
  context.lineWidth = 0.8;
  for (const face of faces) {
    const p = face.points;
    context.beginPath();
    context.moveTo(p[0], p[1]);
    for (let k = 2; k < p.length; k += 2) context.lineTo(p[k], p[k + 1]);
    context.closePath();
    context.fillStyle = face.fill;
    context.strokeStyle = face.fill;
    context.fill();
    context.stroke();
  }

  // The name runs along the top of the label, always the right way up.
  const top = height + 0.398;
  let from = project(view, along[0] * -0.92, top, along[2] * -0.92);
  let to = project(view, along[0] * -0.14, top, along[2] * -0.14);
  if (to[0] < from[0]) [from, to] = [to, from];
  const run = Math.hypot(to[0] - from[0], to[1] - from[1]);
  const half = project(view, across[0] * 0.2 - along[0] * 0.53, top, across[2] * 0.2 - along[2] * 0.53);
  const mid = project(view, along[0] * -0.53, top, along[2] * -0.53);
  const tall = Math.max(Math.hypot(half[0] - mid[0], half[1] - mid[1]), view.width * 0.012);
  if (run > view.width * 0.05) {
    context.save();
    context.translate((from[0] + to[0]) / 2, (from[1] + to[1]) / 2);
    context.rotate(Math.atan2(to[1] - from[1], to[0] - from[0]));
    context.scale(1, Math.min(1, (tall * 1.5) / (run * 0.24)));
    context.font = `${run * 0.2}px Bungee, Impact, sans-serif`;
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillStyle = "#fff";
    context.fillText("AURORA", 0, -run * 0.11);
    context.fillStyle = "#FFD700";
    context.fillText("DARE", 0, run * 0.12);
    context.restore();
  }
}
