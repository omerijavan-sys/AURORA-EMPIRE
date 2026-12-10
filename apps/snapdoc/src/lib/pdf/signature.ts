// Smooth vector signatures. Raw pointer samples are smoothed (Chaikin corner cutting), given a pen-like width that
// thins when you move fast, and turned into filled SVG outlines. The same path is drawn on the pad, in previews and
// as true vector shapes in the PDF, so it stays sharp at any zoom.

export interface SigPoint {
  x: number;
  y: number;
  t: number; // ms
}
export type Stroke = SigPoint[];

export interface PenOptions {
  minWidth: number;
  maxWidth: number;
}

export const DEFAULT_PEN: PenOptions = { minWidth: 1.4, maxWidth: 4.2 };

/** Chaikin smoothing; keeps the end points so strokes still start and stop where the pen did. */
export function chaikin(pts: SigPoint[], iterations = 2): SigPoint[] {
  let p = pts;
  for (let k = 0; k < iterations && p.length > 2; k++) {
    const out: SigPoint[] = [p[0]];
    for (let i = 0; i < p.length - 1; i++) {
      const a = p[i];
      const b = p[i + 1];
      out.push({ x: 0.75 * a.x + 0.25 * b.x, y: 0.75 * a.y + 0.25 * b.y, t: 0.75 * a.t + 0.25 * b.t });
      out.push({ x: 0.25 * a.x + 0.75 * b.x, y: 0.25 * a.y + 0.75 * b.y, t: 0.25 * a.t + 0.75 * b.t });
    }
    out.push(p[p.length - 1]);
    p = out;
  }
  return p;
}

/** Pen width per point from speed (px/ms): slow = thick, fast = thin, eased so it never jumps. */
export function widths(pts: SigPoint[], pen: PenOptions = DEFAULT_PEN): number[] {
  const out: number[] = [];
  let w = (pen.minWidth + pen.maxWidth) / 2;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)];
    const b = pts[i];
    const dt = Math.max(1, b.t - a.t);
    const v = Math.hypot(b.x - a.x, b.y - a.y) / dt;
    const target = Math.max(pen.minWidth, pen.maxWidth - v * 1.6);
    w = i === 0 ? target : w * 0.7 + target * 0.3;
    out.push(w);
  }
  return out;
}

const f = (n: number) => (Math.round(n * 10) / 10).toString();

function dot(x: number, y: number, r: number): string {
  // Circle as two arcs.
  return `M${f(x - r)} ${f(y)}a${f(r)} ${f(r)} 0 1 0 ${f(2 * r)} 0a${f(r)} ${f(r)} 0 1 0 ${f(-2 * r)} 0Z`;
}

/** One filled outline per stroke: left edge forward, round-ish cap, right edge back. */
export function strokeToPath(stroke: Stroke, pen: PenOptions = DEFAULT_PEN): string {
  if (!stroke.length) return "";
  // Drop points that didn't move, they make spiky normals.
  const raw = stroke.filter((p, i) => i === 0 || Math.hypot(p.x - stroke[i - 1].x, p.y - stroke[i - 1].y) > 0.4);
  if (raw.length < 2) return dot(raw[0].x, raw[0].y, pen.maxWidth / 2);
  const pts = chaikin(raw);
  const w = widths(pts, pen);
  const left: string[] = [];
  const right: string[] = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(pts.length - 1, i + 1)];
    let nx = -(b.y - a.y);
    let ny = b.x - a.x;
    const len = Math.hypot(nx, ny) || 1;
    nx /= len;
    ny /= len;
    const h = w[i] / 2;
    left.push(`${f(pts[i].x + nx * h)} ${f(pts[i].y + ny * h)}`);
    right.push(`${f(pts[i].x - nx * h)} ${f(pts[i].y - ny * h)}`);
  }
  const end = pts[pts.length - 1];
  const start = pts[0];
  return (
    `M${left[0]}L${left.slice(1).join("L")}` +
    `A${f(w[w.length - 1] / 2)} ${f(w[w.length - 1] / 2)} 0 0 1 ${right[right.length - 1]}` +
    `L${right.slice(0, -1).reverse().join("L")}` +
    `A${f(w[0] / 2)} ${f(w[0] / 2)} 0 0 1 ${left[0]}Z` +
    // Round joins at the ends so stops look inked, not clipped.
    dot(end.x, end.y, w[w.length - 1] / 2) +
    dot(start.x, start.y, w[0] / 2)
  );
}

export interface SignatureShape {
  path: string;
  width: number;
  height: number;
}

/** The whole signature, cropped to its ink with a little padding, ready to store and stamp. */
export function signatureShape(strokes: Stroke[], pen: PenOptions = DEFAULT_PEN, pad = 6): SignatureShape | null {
  const pts = strokes.flat();
  if (!pts.length) return null;
  const minX = Math.min(...pts.map((p) => p.x)) - pen.maxWidth - pad;
  const minY = Math.min(...pts.map((p) => p.y)) - pen.maxWidth - pad;
  const maxX = Math.max(...pts.map((p) => p.x)) + pen.maxWidth + pad;
  const maxY = Math.max(...pts.map((p) => p.y)) + pen.maxWidth + pad;
  const moved = strokes.map((s) => s.map((p) => ({ x: p.x - minX, y: p.y - minY, t: p.t })));
  return { path: moved.map((s) => strokeToPath(s, pen)).join(""), width: Math.ceil(maxX - minX), height: Math.ceil(maxY - minY) };
}
