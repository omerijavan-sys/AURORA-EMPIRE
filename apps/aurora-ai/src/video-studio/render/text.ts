/**
 * Text, captions, stickers and the Free watermark, drawn with Canvas 2D into a picture the compositor places like any
 * other layer. Sizes are fractions of the frame height, so the drawing is the same at every export size.
 */
import type { TextStyle, Word } from "../types";

export const FONTS: { id: string; name: string; css: string }[] = [
  { id: "Inter", name: "Sans", css: "system-ui, -apple-system, 'Segoe UI', Roboto, Inter, sans-serif" },
  { id: "Serif", name: "Serif", css: "Georgia, 'Times New Roman', serif" },
  { id: "Mono", name: "Mono", css: "ui-monospace, Menlo, Consolas, 'Courier New', monospace" },
  { id: "Impact", name: "Impact", css: "Impact, 'Arial Black', 'Helvetica Neue', sans-serif" },
  { id: "Rounded", name: "Rounded", css: "'Trebuchet MS', 'Arial Rounded MT Bold', system-ui, sans-serif" },
  { id: "Hand", name: "Hand", css: "'Comic Sans MS', 'Chalkboard SE', 'Marker Felt', cursive" },
];
const fontCss = (id: string) => FONTS.find((f) => f.id === id)?.css ?? FONTS[0].css;

export interface Drawn { canvas: HTMLCanvasElement | OffscreenCanvas; w: number; h: number }
const make = (w: number, h: number): HTMLCanvasElement | OffscreenCanvas => {
  if (typeof OffscreenCanvas !== "undefined") return new OffscreenCanvas(w, h);
  const c = document.createElement("canvas"); c.width = w; c.height = h; return c;
};
const rgba = (hex: string, a: number) => {
  const n = parseInt((/^#?([0-9a-f]{6})$/i.exec(hex)?.[1]) ?? "000000", 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
};

/**
 * Draws text in a style for a frame `frameH` pixels tall. `chars` limits how many characters show (typewriter);
 * `words` with `time` highlights the word being said (karaoke captions).
 */
export function drawText(text: string, st: TextStyle, frameH: number, opts: { chars?: number | null; words?: Word[]; time?: number; karaoke?: boolean } = {}): Drawn {
  const px = Math.max(4, st.size * frameH);
  const font = `${st.italic ? "italic " : ""}${st.bold ? "800" : "500"} ${px}px ${fontCss(st.font)}`;
  const measure = make(8, 8).getContext("2d") as CanvasRenderingContext2D;
  measure.font = font;
  try { (measure as unknown as { letterSpacing: string }).letterSpacing = `${st.letter * px}px`; } catch { /* older browsers */ }
  let shown = text;
  if (opts.chars !== null && opts.chars !== undefined) shown = text.slice(0, Math.max(0, opts.chars));
  const lines = (shown || " ").split("\n");
  const full = (text || " ").split("\n");
  const widths = full.map((l) => measure.measureText(l || " ").width);
  const lineH = px * st.line;
  const pad = st.box.on ? st.box.pad * px : 0;
  const strokeW = st.stroke.on ? st.stroke.width * px : 0;
  const sh = st.shadow.on ? (st.shadow.blur * px + Math.max(Math.abs(st.shadow.x), Math.abs(st.shadow.y)) * px) : 0;
  const margin = Math.ceil(pad + strokeW + sh + 2);
  const textW = Math.max(...widths, 1), textH = lineH * full.length;
  const w = Math.ceil(textW + margin * 2), h = Math.ceil(textH + margin * 2);
  const c = make(w, h); const g = c.getContext("2d") as CanvasRenderingContext2D;
  g.font = font;
  try { (g as unknown as { letterSpacing: string }).letterSpacing = `${st.letter * px}px`; } catch { /* ignore */ }
  g.textBaseline = "middle";
  if (st.box.on) {
    g.fillStyle = rgba(st.box.color, st.box.opacity);
    const r = Math.min(st.box.radius * px, (textH + pad * 2) / 2);
    const bx = margin - pad, by = margin - pad, bw = textW + pad * 2, bh = textH + pad * 2;
    g.beginPath();
    if ((g as unknown as { roundRect?: unknown }).roundRect) (g as unknown as { roundRect: (x: number, y: number, w: number, h: number, r: number) => void }).roundRect(bx, by, bw, bh, r);
    else g.rect(bx, by, bw, bh);
    g.fill();
  }
  // karaoke: which word is being said, counted across the text's words
  let sayIdx = -1;
  if (opts.karaoke && opts.words?.length && opts.time !== undefined) sayIdx = opts.words.findIndex((x) => opts.time! >= x.s && opts.time! < x.e);
  let wordN = 0;
  lines.forEach((line, i) => {
    const lw = widths[i] ?? measure.measureText(line).width;
    const x0 = st.align === "left" ? margin : st.align === "right" ? margin + textW - lw : margin + (textW - lw) / 2;
    const y = margin + lineH * i + lineH / 2;
    const parts = sayIdx >= 0 ? line.split(/(\s+)/) : [line];
    let x = x0;
    for (const part of parts) {
      const isWord = sayIdx >= 0 && part.trim().length > 0;
      const fill = isWord && wordN === sayIdx ? st.highlight : st.color;
      if (st.shadow.on) { g.shadowColor = st.shadow.color; g.shadowBlur = st.shadow.blur * px; g.shadowOffsetX = st.shadow.x * px; g.shadowOffsetY = st.shadow.y * px; }
      if (st.stroke.on) { g.lineJoin = "round"; g.lineWidth = strokeW * 2; g.strokeStyle = st.stroke.color; g.strokeText(part, x, y); g.shadowColor = "transparent"; }
      g.fillStyle = fill; g.fillText(part, x, y);
      g.shadowColor = "transparent";
      x += g.measureText(part).width;
      if (isWord) wordN++;
    }
  });
  return { canvas: c, w, h };
}

/** An emoji sticker at a size (fraction of frame height). */
export function drawEmoji(emoji: string, frameH: number, size = 0.18): Drawn {
  const px = Math.max(8, size * frameH);
  const w = Math.ceil(px * 1.3), h = Math.ceil(px * 1.3);
  const c = make(w, h); const g = c.getContext("2d") as CanvasRenderingContext2D;
  g.font = `${px}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`;
  g.textAlign = "center"; g.textBaseline = "middle";
  g.fillText(emoji, w / 2, h / 2 + px * 0.05);
  return { canvas: c, w, h };
}

/** "Made with Aurora AI", bottom right, on Free exports and their preview. */
export function drawWatermark(frameH: number): Drawn {
  const px = Math.max(10, frameH * 0.032);
  const label = "Made with Aurora AI";
  const m = make(8, 8).getContext("2d") as CanvasRenderingContext2D;
  m.font = `800 ${px}px system-ui, sans-serif`;
  const tw = m.measureText(label).width;
  const w = Math.ceil(tw + px * 2.6), h = Math.ceil(px * 2);
  const c = make(w, h); const g = c.getContext("2d") as CanvasRenderingContext2D;
  g.fillStyle = "rgba(0,0,0,0.35)";
  g.beginPath();
  if ((g as unknown as { roundRect?: unknown }).roundRect) (g as unknown as { roundRect: (x: number, y: number, w: number, h: number, r: number) => void }).roundRect(0, 0, w, h, h / 2); else g.rect(0, 0, w, h);
  g.fill();
  const grad = g.createLinearGradient(0, 0, w, 0); grad.addColorStop(0, "#67e8f9"); grad.addColorStop(1, "#f0abfc");
  g.fillStyle = grad; g.beginPath(); g.arc(h / 2, h / 2, px * 0.38, 0, Math.PI * 2); g.fill();
  g.font = `800 ${px}px system-ui, sans-serif`; g.textBaseline = "middle"; g.fillStyle = "rgba(255,255,255,0.92)";
  g.fillText(label, h * 0.95, h / 2 + 1);
  return { canvas: c, w, h };
}

/** Confetti over the whole frame at `local` seconds into the effect; the same at the same time in preview and export. */
export function drawConfetti(w: number, h: number, local: number, amount: number): Drawn {
  const c = make(w, h); const g = c.getContext("2d") as CanvasRenderingContext2D;
  const n = Math.round(40 + amount * 160);
  const colors = ["#f472b6", "#22d3ee", "#facc15", "#a78bfa", "#34d399", "#fb923c"];
  for (let i = 0; i < n; i++) {
    const r = (k: number) => { const x = Math.sin((i + 1) * 12.9898 + k * 78.233) * 43758.5453; return x - Math.floor(x); };
    const speed = 0.15 + r(1) * 0.35, sway = (r(2) - 0.5) * 0.15;
    const y = ((r(3) + local * speed) % 1.2) - 0.1;
    const x = r(4) + Math.sin(local * (1 + r(5) * 2) + i) * sway;
    const s = (0.006 + r(6) * 0.01) * h;
    g.save(); g.translate(x * w, y * h); g.rotate(local * (2 + r(7) * 4) + i);
    g.fillStyle = colors[i % colors.length]; g.fillRect(-s / 2, -s / 4, s, s / 2); g.restore();
  }
  return { canvas: c, w, h };
}
