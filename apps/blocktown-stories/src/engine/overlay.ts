import type { Word } from '../../shared/types';
import { wordAt } from '../../shared/timeline';
import { easeOutBack } from './kit';

export const CAPTION_STYLES = {
  yellow: { label: 'Bold yellow', fill: '#ffe100', stroke: '#000000', box: '' },
  white: { label: 'Clean white', fill: '#ffffff', stroke: '#000000', box: '' },
  green: { label: 'Aura green', fill: '#3dff6e', stroke: '#06210d', box: '' },
  boxed: { label: 'Yellow box', fill: '#111111', stroke: '', box: '#ffe100' },
} as const;
export type CaptionStyle = keyof typeof CAPTION_STYLES;

export const captionText = (word: string) => word.replace(/^["'“‘(]+|[.,;:"'”’)—-]+$/g, '').toUpperCase();

export function drawCaption(g: CanvasRenderingContext2D, words: Word[], t: number, style: CaptionStyle) {
  const i = wordAt(words, t);
  if (i < 0) return;
  const text = captionText(words[i].text);
  if (!text) return;
  const { width, height } = g.canvas;
  const s = CAPTION_STYLES[style];
  const age = t - words[i].start;
  const scale = 0.6 + 0.4 * easeOutBack(age / 0.16);
  const size = 140;
  g.save();
  g.translate(width / 2, height * 0.78);
  g.scale(scale, scale);
  g.font = `900 ${size}px Nunito, "Arial Rounded MT Bold", Arial, sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  const measured = Math.min(g.measureText(text).width, width - 140);
  if (s.box) {
    g.fillStyle = s.box;
    g.beginPath();
    g.roundRect(-measured / 2 - 40, -size * 0.66, measured + 80, size * 1.28, 36);
    g.fill();
  }
  if (s.stroke) {
    g.strokeStyle = s.stroke;
    g.lineWidth = 34;
    g.strokeText(text, 0, 8, width - 140);
    g.strokeText(text, 0, 0, width - 140);
  }
  g.fillStyle = s.fill;
  g.fillText(text, 0, 0, width - 140);
  g.restore();
}
