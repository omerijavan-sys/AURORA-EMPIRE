/**
 * One frame of a project at time t: every visible track, bottom to top, through the compositor. The preview and the
 * export call this with their own way of getting video frames (FrameProvider), so the layout is the same in both.
 */
import { activeOn, animAt, filterById, mergedAdjust, motionAt, srcTime, tfAt, visualOrder } from "../anim";
import type { ClipItem, EffectItem, Item, MediaInfo, Project, StickerItem, TextItem } from "../types";
import { Compositor, type LayerOpts } from "./gl";
import { drawConfetti, drawEmoji, drawText, drawWatermark, type Drawn } from "./text";

export interface Picture { img: TexImageSource; w: number; h: number }
export interface FrameProvider {
  media(id: string): MediaInfo | undefined;
  /** The picture for a clip or image sticker at a time in its file, or null while it isn't ready. */
  frame(item: ClipItem | StickerItem, srcT: number): Picture | null;
}
export interface Placed { id: string; cx: number; cy: number; w: number; h: number; rotation: number }

const drawCache = new Map<string, { sig: string; d: Drawn }>();
const cached = (key: string, sig: string, make: () => Drawn): Drawn => {
  const hit = drawCache.get(key);
  if (hit && hit.sig === sig) return hit.d;
  const d = make(); drawCache.set(key, { sig, d });
  if (drawCache.size > 400) drawCache.delete(drawCache.keys().next().value as string);
  return d;
};

function clipOpts(c: ClipItem, pic: Picture, W: number, H: number, t: number, extraOpacity = 1): LayerOpts {
  const tf = tfAt(c, t);
  const cw = pic.w * Math.max(0.01, 1 - c.crop.l - c.crop.r), ch = pic.h * Math.max(0.01, 1 - c.crop.t - c.crop.b);
  const fit = Math.min(W / cw, H / ch);
  const mo = motionAt(c.fx, t - c.start, c.dur);
  const f = filterById(c.filter.id);
  const glitch = c.fx.find((x) => x.id === "glitch")?.amount ?? 0, rgb = c.fx.find((x) => x.id === "rgbSplit")?.amount ?? 0;
  return {
    cx: (tf.x + mo.dx) * W, cy: (tf.y + mo.dy) * H, w: cw * fit * tf.scale * mo.scale, h: ch * fit * tf.scale * mo.scale,
    rotation: tf.rotation + mo.rotation, flipH: tf.flipH, flipV: tf.flipV, opacity: tf.opacity * extraOpacity,
    crop: c.crop, adjust: mergedAdjust(c.adjust, c.filter.id, c.filter.amount), matrix: f.m ?? null, matrixAmount: c.filter.amount,
    chroma: c.chroma, mask: c.mask, glitch, rgb, time: t,
  };
}

/**
 * Draws the frame. Returns where each item landed (for picking and handles in the preview) and whether every video frame
 * it needed was ready.
 */
export function renderFrame(comp: Compositor, p: Project, t: number, src: FrameProvider, o: { watermark?: boolean } = {}): { placed: Placed[]; ready: boolean } {
  const W = comp.w, H = comp.h;
  const placed: Placed[] = [];
  let ready = true;
  comp.begin();
  const soloVisual = p.tracks.some((tr) => tr.solo && tr.kind !== "audio" && tr.kind !== "voice");
  for (const track of visualOrder(p)) {
    if (soloVisual && !track.solo) continue;
    const on = activeOn(track, t);
    if (on.trans) {
      const { a, b, id, p: prog } = on.trans;
      const pa = src.frame(a, srcTime(a, t, src.media(a.mediaId)?.duration ?? null, p.fps));
      const pb = src.frame(b, srcTime(b, t, src.media(b.mediaId)?.duration ?? null, p.fps));
      if (!pa || !pb) { ready = false; }
      if (pa && pb) {
        comp.transition({ key: `c:${a.id}`, img: pa.img, w: pa.w, h: pa.h, o: clipOpts(a, pa, W, H, Math.min(t, a.start + a.dur - 1e-3)) },
          { key: `c:${b.id}`, img: pb.img, w: pb.w, h: pb.h, o: clipOpts(b, pb, W, H, Math.max(t, b.start)) }, id, prog, b.blend);
      } else if (pa || pb) {
        const [c, pic] = pa ? [a, pa] : [b, pb!];
        comp.draw(`c:${c.id}`, pic.img, pic.w, pic.h, clipOpts(c, pic, W, H, t), c.blend);
      }
      continue;
    }
    for (const it of on.items) {
      const r = drawItem(comp, p, it, t, src, W, H);
      if (r === false) ready = false;
      else if (r) placed.push(r);
    }
  }
  if (o.watermark) {
    const d = cached("wm", `${H}`, () => drawWatermark(H));
    const m = H * 0.03;
    comp.draw("wm", d.canvas, d.w, d.h, { cx: W - m - d.w / 2, cy: H - m - d.h / 2, w: d.w, h: d.h, rotation: 0, flipH: false, flipV: false, opacity: 1 });
  }
  comp.end(p.bg);
  return { placed, ready };
}

function drawItem(comp: Compositor, p: Project, it: Item, t: number, src: FrameProvider, W: number, H: number): Placed | null | false {
  if (it.type === "clip") {
    const pic = src.frame(it, srcTime(it, t, src.media(it.mediaId)?.duration ?? null, p.fps));
    if (!pic) return false;
    const o = clipOpts(it, pic, W, H, t);
    comp.draw(`c:${it.id}`, pic.img, pic.w, pic.h, o, it.blend);
    if (it.fx.some((f) => f.id === "confetti")) confetti(comp, it.fx.find((f) => f.id === "confetti")!.amount, t - it.start);
    return { id: it.id, cx: o.cx, cy: o.cy, w: o.w, h: o.h, rotation: o.rotation };
  }
  if (it.type === "text") return drawTextItem(comp, it, t, W, H);
  if (it.type === "sticker") return drawSticker(comp, it, t, src, W, H);
  if (it.type === "effect") { frameFx(comp, it, t); return null; }
  return null;
}

function drawTextItem(comp: Compositor, it: TextItem, t: number, W: number, H: number): Placed | null {
  const tf = tfAt(it, t);
  const a = animAt(it.anim, it.start, it.dur, t, it.text.length);
  const say = it.karaoke && it.words?.length ? it.words.findIndex((w) => t >= w.s && t < w.e) : -1;
  const sig = JSON.stringify([it.text, it.style, H, a.chars, say]);
  const d = cached(`t:${it.id}`, sig, () => drawText(it.text, it.style, H, { chars: a.chars, words: it.words, time: t, karaoke: it.karaoke }));
  const o: LayerOpts = { cx: (tf.x + a.dx) * W, cy: (tf.y + a.dy) * H, w: d.w * tf.scale * a.scale, h: d.h * tf.scale * a.scale,
    rotation: tf.rotation + a.rotation, flipH: tf.flipH, flipV: tf.flipV, opacity: tf.opacity * a.opacity };
  if (o.opacity <= 0.001) return { id: it.id, cx: o.cx, cy: o.cy, w: o.w, h: o.h, rotation: o.rotation };
  comp.draw(`t:${it.id}`, d.canvas, d.w, d.h, o, it.blend);
  return { id: it.id, cx: o.cx, cy: o.cy, w: o.w, h: o.h, rotation: o.rotation };
}

function drawSticker(comp: Compositor, it: StickerItem, t: number, src: FrameProvider, W: number, H: number): Placed | null | false {
  const tf = tfAt(it, t);
  const a = animAt(it.anim, it.start, it.dur, t);
  let pic: Picture | null;
  if (it.emoji) { const d = cached(`s:${it.id}`, `${it.emoji}:${H}`, () => drawEmoji(it.emoji!, H)); pic = { img: d.canvas, w: d.w, h: d.h }; }
  else pic = src.frame(it, t - it.start);
  if (!pic) return false;
  const base = it.emoji ? 1 : Math.min(W / pic.w, H / pic.h);
  const o: LayerOpts = { cx: (tf.x + a.dx) * W, cy: (tf.y + a.dy) * H, w: pic.w * base * tf.scale * a.scale, h: pic.h * base * tf.scale * a.scale,
    rotation: tf.rotation + a.rotation, flipH: tf.flipH, flipV: tf.flipV, opacity: tf.opacity * a.opacity };
  comp.draw(`s:${it.id}`, pic.img, pic.w, pic.h, o, it.blend);
  return { id: it.id, cx: o.cx, cy: o.cy, w: o.w, h: o.h, rotation: o.rotation };
}

function frameFx(comp: Compositor, it: EffectItem, t: number) {
  const local = t - it.start, f = it.fx;
  if (f.id === "confetti") { confetti(comp, f.amount, local); return; }
  const mo = motionAt([f], local, it.dur);
  comp.frameEffect({ rotation: mo.rotation, flipH: false, flipV: false, opacity: 1, scale: mo.scale, dx: mo.dx, dy: mo.dy,
    glitch: f.id === "glitch" ? f.amount : 0, rgb: f.id === "rgbSplit" ? f.amount : 0, time: t });
}

function confetti(comp: Compositor, amount: number, local: number) {
  const W = comp.w, H = comp.h;
  const d = drawConfetti(W, H, local, amount);
  comp.draw("fx:confetti", d.canvas, d.w, d.h, { cx: W / 2, cy: H / 2, w: W, h: H, rotation: 0, flipH: false, flipV: false, opacity: 1 });
}
