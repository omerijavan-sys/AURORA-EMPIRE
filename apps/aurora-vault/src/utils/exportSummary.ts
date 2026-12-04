/**
 * Financial Summary export — renders a branded A4 report onto a <canvas>,
 * then downloads it as PNG or wraps the JPEG in a minimal hand-built PDF.
 * Zero dependencies.
 */
import { Capacitor } from '@capacitor/core';
import type { Goal, Settings, Transaction } from '../types';
import { computeRunway, dailyFlow, topCategories, totals, inRange, startOfDay } from './analytics';
import { ksh, fmtDate } from './format';

export interface SummaryInput {
  transactions: Transaction[];
  goals: Goal[];
  settings: Settings;
  periodDays: number;
}

const W = 1240;
const H = 1754; // A4 @ 150dpi
const PAD = 80;
const FONT = '"Inter", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
const C = {
  bg: '#050508',
  card: 'rgba(255,255,255,0.05)',
  border: 'rgba(255,255,255,0.12)',
  text: '#f4f4f5',
  muted: '#a1a1aa',
  dim: '#71717a',
  emerald: '#34d399',
  cyan: '#22d3ee',
  rose: '#fb7185',
  amber: '#fbbf24',
};

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function card(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  roundRect(ctx, x, y, w, h, 28);
  ctx.fillStyle = C.card;
  ctx.fill();
  ctx.strokeStyle = C.border;
  ctx.lineWidth = 2;
  ctx.stroke();
}

function text(ctx: CanvasRenderingContext2D, s: string, x: number, y: number, size: number, color = C.text, weight = 500, align: CanvasTextAlign = 'left') {
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.fillText(s, x, y);
}

function fit(ctx: CanvasRenderingContext2D, s: string, maxW: number): string {
  if (ctx.measureText(s).width <= maxW) return s;
  let t = s;
  while (t.length > 1 && ctx.measureText(`${t}…`).width > maxW) t = t.slice(0, -1);
  return `${t}…`;
}

export function renderSummaryCanvas(input: SummaryInput): HTMLCanvasElement {
  const { transactions, goals, settings, periodDays } = input;
  const now = new Date();
  const from = new Date(startOfDay(now).getTime() - (periodDays - 1) * 86_400_000);
  const period = inRange(transactions, from, now);
  const t = totals(period);
  const runway = computeRunway(transactions, goals, settings, now);
  const cats = topCategories(period, 6);
  const flow = dailyFlow(transactions, 7, now);

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  // Background + aurora glows
  ctx.fillStyle = C.bg;
  ctx.fillRect(0, 0, W, H);
  const glow = (x: number, y: number, r: number, color: string) => {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, color);
    g.addColorStop(1, 'transparent');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  };
  glow(120, 80, 620, 'rgba(16,185,129,0.22)');
  glow(W - 80, H - 120, 700, 'rgba(6,182,212,0.18)');

  // Header
  const grad = ctx.createLinearGradient(PAD, 0, PAD + 420, 0);
  grad.addColorStop(0, C.emerald);
  grad.addColorStop(1, C.cyan);
  ctx.font = `800 64px ${FONT}`;
  ctx.fillStyle = grad;
  ctx.textAlign = 'left';
  ctx.fillText('AURORA VAULT', PAD, PAD + 60);
  text(ctx, 'FINANCIAL SUMMARY · AURORA EMPIRE', PAD, PAD + 104, 22, C.muted, 600);
  text(ctx, settings.businessName || 'My Business', W - PAD, PAD + 50, 34, C.text, 700, 'right');
  text(ctx, `${fmtDate(from)} – ${fmtDate(now)}`, W - PAD, PAD + 92, 24, C.muted, 500, 'right');

  // KPI row
  let y = PAD + 160;
  const kpis: [string, string, string][] = [
    ['Revenue (Inflow)', ksh(t.inflow), C.emerald],
    ['Spend (Outflow)', ksh(t.outflow), C.rose],
    ['M-Pesa Fees', ksh(t.fees), C.amber],
    ['Net Profit', ksh(t.net), t.net >= 0 ? C.cyan : C.rose],
  ];
  const kw = (W - PAD * 2 - 3 * 24) / 4;
  kpis.forEach(([label, value, color], i) => {
    const x = PAD + i * (kw + 24);
    card(ctx, x, y, kw, 170);
    text(ctx, label.toUpperCase(), x + 28, y + 50, 18, C.muted, 600);
    let size = 40;
    ctx.font = `700 ${size}px ${FONT}`;
    while (size > 22 && ctx.measureText(value).width > kw - 56) ctx.font = `700 ${(size -= 2)}px ${FONT}`;
    text(ctx, value, x + 28, y + 118, size, color, 700);
  });

  // Margin & runway strip
  y += 200;
  card(ctx, PAD, y, W - PAD * 2, 150);
  const margin = t.inflow > 0 ? (t.net / t.inflow) * 100 : 0;
  const strip: [string, string][] = [
    ['Profit margin', `${margin.toFixed(1)}%`],
    ['Daily burn', ksh(runway.dailyBurn)],
    ['Cash on hand', ksh(runway.cash)],
    ['Runway', Number.isFinite(runway.runwayDays) ? `${Math.floor(runway.runwayDays)} days` : '∞'],
  ];
  const sw = (W - PAD * 2) / 4;
  strip.forEach(([label, value], i) => {
    const x = PAD + i * sw + 28;
    text(ctx, label.toUpperCase(), x, y + 56, 18, C.muted, 600);
    text(ctx, value, x, y + 108, 34, C.text, 700);
  });

  // 7-day chart
  y += 180;
  const chartH = 420;
  card(ctx, PAD, y, W - PAD * 2, chartH);
  text(ctx, '7-Day Inflow vs Outflow', PAD + 28, y + 56, 28, C.text, 700);
  text(ctx, '● Inflow', W - PAD - 200, y + 56, 20, C.emerald, 600);
  text(ctx, '● Outflow', W - PAD - 100, y + 56, 20, C.rose, 600);
  const max = Math.max(1, ...flow.flatMap((d) => [d.inflow, d.outflow]));
  const plotTop = y + 100;
  const plotH = chartH - 170;
  const gw = (W - PAD * 2 - 56) / flow.length;
  ctx.strokeStyle = 'rgba(255,255,255,0.07)';
  ctx.lineWidth = 1;
  for (let i = 0; i <= 4; i++) {
    const gy = plotTop + (plotH * i) / 4;
    ctx.beginPath();
    ctx.moveTo(PAD + 28, gy);
    ctx.lineTo(W - PAD - 28, gy);
    ctx.stroke();
  }
  flow.forEach((d, i) => {
    const gx = PAD + 28 + i * gw;
    const bw = Math.min(40, gw / 3);
    const cx = gx + gw / 2;
    const ih = (d.inflow / max) * plotH;
    const oh = (d.outflow / max) * plotH;
    ctx.fillStyle = C.emerald;
    roundRect(ctx, cx - bw - 3, plotTop + plotH - ih, bw, Math.max(ih, 2), 8);
    ctx.fill();
    ctx.fillStyle = C.rose;
    roundRect(ctx, cx + 3, plotTop + plotH - oh, bw, Math.max(oh, 2), 8);
    ctx.fill();
    text(ctx, d.label, cx, plotTop + plotH + 40, 20, C.muted, 600, 'center');
  });

  // Categories + Goals side by side
  y += chartH + 30;
  const colW = (W - PAD * 2 - 24) / 2;
  const boxH = 560;
  card(ctx, PAD, y, colW, boxH);
  text(ctx, 'Top Spending Categories', PAD + 28, y + 56, 26, C.text, 700);
  if (!cats.length) text(ctx, 'No spending in this period', PAD + 28, y + 110, 22, C.dim);
  cats.forEach((c, i) => {
    const ry = y + 110 + i * 72;
    ctx.font = `600 22px ${FONT}`;
    text(ctx, fit(ctx, c.category, colW - 240), PAD + 28, ry, 22, C.text, 600);
    text(ctx, ksh(c.amount), PAD + colW - 28, ry, 22, C.muted, 600, 'right');
    roundRect(ctx, PAD + 28, ry + 16, colW - 56, 12, 6);
    ctx.fillStyle = 'rgba(255,255,255,0.07)';
    ctx.fill();
    const g = ctx.createLinearGradient(PAD + 28, 0, PAD + colW, 0);
    g.addColorStop(0, C.emerald);
    g.addColorStop(1, C.cyan);
    ctx.fillStyle = g;
    roundRect(ctx, PAD + 28, ry + 16, Math.max(12, (colW - 56) * c.share), 12, 6);
    ctx.fill();
  });

  const gx0 = PAD + colW + 24;
  card(ctx, gx0, y, colW, boxH);
  text(ctx, 'Goal Lock Jars', gx0 + 28, y + 56, 26, C.text, 700);
  if (!goals.length) text(ctx, 'No savings jars yet', gx0 + 28, y + 110, 22, C.dim);
  goals.slice(0, 5).forEach((g, i) => {
    const ry = y + 120 + i * 86;
    const pct = g.target > 0 ? Math.min(1, g.saved / g.target) : 0;
    const cx = gx0 + 60;
    const cy = ry + 6;
    ctx.lineWidth = 8;
    ctx.strokeStyle = 'rgba(255,255,255,0.1)';
    ctx.beginPath();
    ctx.arc(cx, cy, 28, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = C.emerald;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(cx, cy, 28, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * pct);
    ctx.stroke();
    ctx.lineCap = 'butt';
    text(ctx, `${Math.round(pct * 100)}%`, cx, cy + 7, 16, C.text, 700, 'center');
    ctx.font = `600 22px ${FONT}`;
    text(ctx, fit(ctx, g.name, colW - 160), gx0 + 112, ry, 22, C.text, 600);
    text(ctx, `${ksh(g.saved)} of ${ksh(g.target)}`, gx0 + 112, ry + 32, 19, C.muted, 500);
  });

  // Footer
  ctx.strokeStyle = C.border;
  ctx.beginPath();
  ctx.moveTo(PAD, H - 110);
  ctx.lineTo(W - PAD, H - 110);
  ctx.stroke();
  text(ctx, `Generated ${now.toLocaleString('en-KE')} · ${period.length} transactions in period`, PAD, H - 66, 18, C.dim, 500);
  text(ctx, 'Aurora Vault · Aurora Empire', W - PAD, H - 66, 18, C.dim, 600, 'right');

  return canvas;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1]);
    r.onerror = () => reject(r.error ?? new Error('Could not read file'));
    r.readAsDataURL(blob);
  });
}

/** Browser: trigger a download. Android/iOS app: save to cache and open the native share sheet. */
async function download(blob: Blob, filename: string) {
  if (Capacitor.isNativePlatform()) {
    const [{ Filesystem, Directory }, { Share }] = await Promise.all([import('@capacitor/filesystem'), import('@capacitor/share')]);
    const { uri } = await Filesystem.writeFile({ path: filename, data: await blobToBase64(blob), directory: Directory.Cache });
    try {
      await Share.share({ title: 'Aurora Vault Financial Summary', files: [uri], dialogTitle: 'Save or share your summary' });
    } catch (e) {
      // Closing the share sheet without choosing an app is not an error.
      if (!/cancel/i.test((e as Error).message)) throw e;
    }
    return;
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function fileStem(settings: Settings) {
  const slug = (settings.businessName || 'aurora-vault').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const d = new Date();
  return `${slug}-summary-${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
}

export async function exportSummaryPng(input: SummaryInput): Promise<void> {
  const canvas = renderSummaryCanvas(input);
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG encoding failed'))), 'image/png'),
  );
  await download(blob, `${fileStem(input.settings)}.png`);
}

/** Build a single-page A4 PDF containing one full-bleed JPEG. */
export function buildPdfFromJpeg(jpeg: Uint8Array, width: number, height: number): Blob {
  const enc = new TextEncoder();
  const parts: Uint8Array[] = [];
  const offsets: number[] = [];
  let pos = 0;
  const push = (d: string | Uint8Array) => {
    const b = typeof d === 'string' ? enc.encode(d) : d;
    parts.push(b);
    pos += b.length;
  };
  const PW = 595.28;
  const PH = 841.89;
  const content = `q\n${PW} 0 0 ${PH} 0 0 cm\n/Im0 Do\nQ\n`;

  push('%PDF-1.4\n%âãÏÓ\n');
  offsets[1] = pos;
  push('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
  offsets[2] = pos;
  push('2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n');
  offsets[3] = pos;
  push(`3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PW} ${PH}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>\nendobj\n`);
  offsets[4] = pos;
  push(`4 0 obj\n<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`);
  push(jpeg);
  push('\nendstream\nendobj\n');
  offsets[5] = pos;
  push(`5 0 obj\n<< /Length ${enc.encode(content).length} >>\nstream\n${content}endstream\nendobj\n`);
  const xref = pos;
  push(`xref\n0 6\n0000000000 65535 f \n${offsets.slice(1).map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`);
  push(`trailer\n<< /Size 6 /Root 1 0 R /Info << /Producer (Aurora Vault) /Title (Financial Summary) >> >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(parts as BlobPart[], { type: 'application/pdf' });
}

export async function exportSummaryPdf(input: SummaryInput): Promise<void> {
  const canvas = renderSummaryCanvas(input);
  const dataUrl = canvas.toDataURL('image/jpeg', 0.92);
  const bin = atob(dataUrl.split(',')[1]);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  await download(buildPdfFromJpeg(bytes, canvas.width, canvas.height), `${fileStem(input.settings)}.pdf`);
}
