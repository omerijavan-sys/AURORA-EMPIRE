import type { Word } from '../../shared/types';
import { wordAt } from '../../shared/timeline';
import { easeOutBack } from './kit';

export const CAPTION_STYLES = {
  yellow: { label: 'Bold yellow', fill: '#f3f02a', stroke: '#101000', box: '' },
  white: { label: 'Clean white', fill: '#ffffff', stroke: '#000000', box: '' },
  green: { label: 'Neon green', fill: '#3dff6e', stroke: '#06210d', box: '' },
  boxed: { label: 'Yellow box', fill: '#111111', stroke: '', box: '#ffe100' },
} as const;
export type CaptionStyle = keyof typeof CAPTION_STYLES;

export const captionText = (word: string) => word.replace(/^["'“‘(]+|[.,;:"'”’)—-]+$/g, '');

/** The film is laid out on this grid whatever size it is drawn at. */
export const FRAME = { width: 1080, height: 1920 };
/** Room kept free at each side, where phone apps put their buttons. */
const MARGIN = 110;
const SIZE = 128;

/** Text size that keeps one word inside the safe area without squashing it. */
export const captionSize = (measured: number) => Math.min(SIZE, (SIZE * (FRAME.width - MARGIN * 2)) / Math.max(1, measured));

/** y is the middle of the caption, as a share of the height. */
export function drawCaption(g: CanvasRenderingContext2D, words: Word[], t: number, style: CaptionStyle, y = 0.67) {
  const i = wordAt(words, t);
  if (i < 0) return;
  const text = captionText(words[i].text);
  if (!text) return;
  const { width, height } = FRAME;
  const s = CAPTION_STYLES[style];
  const age = t - words[i].start;
  const scale = 0.6 + 0.4 * easeOutBack(age / 0.16);
  g.save();
  g.translate(width / 2, height * y);
  g.scale(scale, scale);
  const font = (px: number) => `900 ${px}px Nunito, "Arial Rounded MT Bold", Arial, sans-serif`;
  g.font = font(SIZE);
  const size = captionSize(g.measureText(text).width);
  g.font = font(size);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  const measured = g.measureText(text).width;
  if (s.box) {
    g.fillStyle = s.box;
    g.beginPath();
    g.roundRect(-measured / 2 - 40, -size * 0.66, measured + 80, size * 1.28, 36);
    g.fill();
  }
  if (s.stroke) {
    g.strokeStyle = s.stroke;
    g.lineWidth = 24;
    g.strokeText(text, 0, 8);
    g.strokeText(text, 0, 0);
  }
  g.fillStyle = s.fill;
  g.fillText(text, 0, 0);
  g.restore();
}
