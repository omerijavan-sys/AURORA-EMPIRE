import type { Word } from '../../shared/types';
import { wordAt } from '../../shared/timeline';
import { easeOutBack } from './kit';
import { CAPTION_STYLES, type CaptionStyle } from './style';

export * from './style';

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

/** Something the words name and the town has no model of: its picture pops up while it is said. */
export function drawPicture(g: CanvasRenderingContext2D, emoji: string, age: number, left: number, x: number, y: number) {
  const k = Math.max(0.01, 0.2 + 0.8 * easeOutBack(age / 0.26)) * Math.min(1, Math.max(0.01, left / 0.14));
  g.save();
  g.translate(FRAME.width * x, FRAME.height * y);
  g.rotate(Math.sin(age * 4) * 0.05 + (x > 0.5 ? 0.06 : -0.06));
  g.scale(k, k);
  g.shadowColor = 'rgba(20,14,50,0.35)';
  g.shadowBlur = 30;
  g.shadowOffsetY = 10;
  g.fillStyle = '#ffffff';
  g.beginPath();
  g.roundRect(-150, -150, 300, 300, 70);
  g.fill();
  g.shadowColor = 'transparent';
  g.font = '205px "Noto Color Emoji", "Apple Color Emoji", "Segoe UI Emoji", sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#1a1030';
  g.fillText(emoji, 0, 14);
  g.restore();
}

/** Rain and snow in front of the lens. The same moment always looks the same, so an export matches the preview. */
export function drawWeather(g: CanvasRenderingContext2D, sky: string, t: number) {
  if (sky !== 'rain' && sky !== 'storm' && sky !== 'snow') return;
  const { width, height } = FRAME, chance = (n: number) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
  g.save();
  if (sky === 'snow') {
    g.fillStyle = 'rgba(255,255,255,0.92)';
    g.beginPath();
    for (let i = 0; i < 110; i++) {
      const r = 4 + chance(i) * 9, y = ((chance(i + 200) + t * (0.1 + r * 0.014)) % 1) * (height + 60) - 30, x = ((chance(i + 400) * width + Math.sin(t * 1.3 + i) * 45) + width) % width;
      g.moveTo(x + r, y);
      g.arc(x, y, r, 0, 7);
    }
    g.fill();
  } else {
    g.strokeStyle = 'rgba(214,232,255,0.55)';
    g.lineCap = 'round';
    for (const near of [0, 1]) {
      g.lineWidth = near ? 5 : 2.5;
      g.beginPath();
      for (let i = 0; i < (near ? 45 : 95); i++) {
        const n = i + near * 300, length = near ? 105 : 58, y = ((chance(n) + t * (near ? 1.9 : 1.35) * (0.85 + chance(n + 60) * 0.3)) % 1) * (height + 240) - 120, x = chance(n + 90) * (width + 200) - 60 - y * 0.09;
        g.moveTo(x, y);
        g.lineTo(x - length * 0.1, y + length);
      }
      g.stroke();
    }
    const flash = sky === 'storm' ? Math.max(0, 1 - ((t % 3.1) / 0.22)) : 0;
    if (flash > 0) { g.fillStyle = `rgba(235,242,255,${flash * 0.6})`; g.fillRect(0, 0, width, height); }
  }
  g.restore();
}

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
