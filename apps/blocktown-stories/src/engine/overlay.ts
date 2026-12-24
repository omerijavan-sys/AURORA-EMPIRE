import type { Word } from '../../shared/types';
import { wordAt } from '../../shared/timeline';
import { easeOutBack } from './kit';

export const CAPTION_STYLES = {
  yellow: { label: 'Bold yellow', fill: '#ffe81a', rest: '#ffffff', stroke: '#101000', box: '' },
  white: { label: 'Dark box', fill: '#ffe81a', rest: '#ffffff', stroke: '', box: 'rgba(18,20,32,0.82)' },
  green: { label: 'Neon green', fill: '#3dff6e', rest: '#ffffff', stroke: '#06210d', box: '' },
  boxed: { label: 'Yellow box', fill: '#e3192f', rest: '#111111', stroke: '', box: '#ffe100' },
} as const;
export type CaptionStyle = keyof typeof CAPTION_STYLES;

export const captionText = (word: string) => word.replace(/["“”]/g, '').replace(/^['‘(]+|[.,;:'’)—-]+$/g, '');

/** The film is laid out on this grid whatever size it is drawn at. */
export const FRAME = { width: 1080, height: 1920 };
/** Room kept free at each side, where phone apps put their buttons. */
export const MARGIN = 90;
export const SIZE = 108;
const FONT = 'Nunito, "Arial Rounded MT Bold", Arial, sans-serif';

/** Text size that keeps a line of words inside the safe area without squashing it. */
export const captionSize = (measured: number) => Math.min(SIZE, (SIZE * (FRAME.width - MARGIN * 2)) / Math.max(1, measured));

/** Two to four words at a time, the one being said in the colour of the style. y is the middle of the caption, as a share of the height. */
export function drawCaption(g: CanvasRenderingContext2D, words: Word[], groups: Array<[number, number]>, t: number, style: CaptionStyle, y = 0.78) {
  const i = wordAt(words, t);
  if (i < 0) return;
  const [from, to] = groups.find(([a, b]) => i >= a && i <= b) ?? [i, i];
  const texts = words.slice(from, to + 1).map((w) => captionText(w.text));
  if (!texts.some(Boolean)) return;
  const { width, height } = FRAME;
  const s = CAPTION_STYLES[style];
  const scale = 0.8 + 0.2 * easeOutBack((t - words[from].start) / 0.16);
  g.save();
  g.translate(width / 2, height * y);
  g.scale(scale, scale);
  g.font = `900 ${SIZE}px ${FONT}`;
  const line = texts.filter(Boolean).join(' ');
  const size = captionSize(g.measureText(line).width);
  g.font = `900 ${size}px ${FONT}`;
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  const total = g.measureText(line).width, space = g.measureText(' ').width;
  if (s.box) {
    g.fillStyle = s.box;
    g.beginPath();
    g.roundRect(-total / 2 - 36, -size * 0.66, total + 72, size * 1.28, 32);
    g.fill();
  }
  const each = (draw: (text: string, x: number, spoken: boolean) => void) => {
    let x = -total / 2;
    texts.forEach((text, k) => { if (!text) return; draw(text, x, from + k === i); x += g.measureText(text).width + space; });
  };
  if (s.stroke) {
    g.strokeStyle = s.stroke;
    g.lineWidth = size * 0.19;
    each((text, x) => { g.strokeText(text, x, 7); g.strokeText(text, x, 0); });
  }
  each((text, x, spoken) => { g.fillStyle = spoken ? s.fill : s.rest; g.fillText(text, x, 0); });
  g.restore();
}

/** The big question at the end. age: seconds since it came on. */
export function drawEnding(g: CanvasRenderingContext2D, text: string, age: number) {
  if (age < 0 || !text) return;
  g.save();
  g.translate(FRAME.width / 2, FRAME.height * 0.155);
  g.rotate(-0.035 + Math.sin(age * 5) * 0.008);
  const pop = 0.3 + 0.7 * easeOutBack(age / 0.28);
  g.scale(pop, pop);
  g.font = `900 210px ${FONT}`;
  g.font = `900 ${Math.min(210, (210 * 900) / g.measureText(text).width)}px ${FONT}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  g.lineWidth = 40;
  g.strokeStyle = '#1a1030';
  g.strokeText(text, 0, 12);
  g.strokeText(text, 0, 0);
  g.fillStyle = '#ffe11a';
  g.fillText(text, 0, 0);
  g.restore();
}

export const WATERMARK = 'BlockTown Stories · auroraprime.co.ke';
/** In the bottom corner, small but readable on a phone, and clear of the captions. */
export function drawWatermark(g: CanvasRenderingContext2D, text: string) {
  if (!text) return;
  g.save();
  g.font = `900 34px ${FONT}`;
  g.textAlign = 'left';
  g.textBaseline = 'alphabetic';
  g.lineJoin = 'round';
  g.lineWidth = 7;
  g.strokeStyle = 'rgba(0,0,0,0.45)';
  g.fillStyle = 'rgba(255,255,255,0.88)';
  g.strokeText(text, 44, FRAME.height - 48);
  g.fillText(text, 44, FRAME.height - 48);
  g.restore();
}
