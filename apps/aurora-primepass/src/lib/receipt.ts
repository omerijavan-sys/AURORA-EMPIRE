/**
 * Receipts.
 *  - A receipt is a compact record of an order plus a checksum. The checksum catches typos and accidental
 *    damage. It is NOT a signature: anyone can make a receipt that passes it.
 *  - In TEST MODE the receipt says so, in large letters, everywhere. In LIVE MODE it carries the M-Pesa or
 *    Paystack reference, which the seller can confirm against their own statement.
 */
import LZString from 'lz-string';
import qrcode from 'qrcode-generator';
import type { Order, OrderMode } from '../types';
import { Capacitor } from '@capacitor/core';
import { sha256Hex } from './crypto';
import { saveBlob } from './files';
import { DEFAULT_LINK_BASE } from './payLink';
import { fmtDate, money } from './format';

export interface ReceiptData {
  r: string; o: string; sid: string; sn: string; t: string; a: number; c: Order['currency']; ka?: number;
  m: Order['method']; d: string; mode: OrderMode; mr?: string; ms?: string; ph?: string; dl: Order['delivery'];
}

const toData = (o: Order): ReceiptData => ({
  r: o.ref, o: o.offerId, sid: o.sellerId, sn: o.sellerName, t: o.title, a: o.amount, c: o.currency, ka: o.chargedKes,
  m: o.method, d: o.createdAt, mode: o.mode, mr: o.providerRef,
  ms: o.milestone ? `${o.milestone.title} (${o.milestone.index + 1}/${o.milestone.of})` : undefined, ph: o.buyerPhone, dl: o.delivery,
});

const checksumOf = async (d: ReceiptData) => (await sha256Hex(JSON.stringify(d))).slice(0, 12).toUpperCase();

export async function receiptCode(o: Order): Promise<string> {
  const d = toData(o);
  return LZString.compressToEncodedURIComponent(JSON.stringify({ d, h: await checksumOf(d) }));
}

/** Receipts point back to the address that served this app, so the link always opens where the buyer already is. */
/** In the Android app the page address is internal (https://localhost), so receipts use the public link address instead. */
export const currentBase = () => (Capacitor.isNativePlatform() ? DEFAULT_LINK_BASE : `${location.origin}${location.pathname}`);
export const verifyBase = (base = currentBase()) => `${base}${base.includes('?') ? '&' : '?'}verify=`;
export async function receiptUrl(o: Order, base = currentBase()): Promise<string> { return verifyBase(base) + (await receiptCode(o)); }

export type ReceiptCheck = { ok: true; data: ReceiptData; intact: boolean; checksum: string } | { ok: false };

export async function readReceipt(codeOrUrl: string): Promise<ReceiptCheck> {
  try {
    const m = codeOrUrl.match(/[?&]verify=([^&#\s]+)/);
    const code = (m ? m[1] : codeOrUrl).trim();
    if (!code || code.length > 3000) return { ok: false };
    const json = LZString.decompressFromEncodedURIComponent(code);
    if (!json) return { ok: false };
    const { d, h } = JSON.parse(json) as { d: ReceiptData; h: string };
    if (!d || typeof d.r !== 'string' || typeof d.a !== 'number' || !['KES', 'USD'].includes(d.c) || !['test', 'live'].includes(d.mode)) return { ok: false };
    const checksum = await checksumOf(d);
    return { ok: true, data: d, intact: checksum === h, checksum };
  } catch { return { ok: false }; }
}

export function receiptToOrder(d: ReceiptData): Order {
  const ms = d.ms?.match(/^(.*) \((\d+)\/(\d+)\)$/);
  return {
    ref: d.r, offerId: d.o, sellerId: d.sid, sellerName: d.sn, itemId: '', title: d.t, amount: d.a, currency: d.c, chargedKes: d.ka,
    method: d.m, providerRef: d.mr, buyerPhone: d.ph, delivery: d.dl, mode: d.mode, createdAt: d.d,
    milestone: ms ? { title: ms[1], index: Number(ms[2]) - 1, of: Number(ms[3]) } : undefined,
  };
}

/* ------------------------------ canvas rendering ------------------------------ */

const W = 1080, H = 1560, PAD = 80;
const FONT = '"Inter", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function txt(ctx: CanvasRenderingContext2D, s: string, x: number, y: number, size: number, color: string, weight = 500, align: CanvasTextAlign = 'left', maxW?: number) {
  ctx.font = `${weight} ${size}px ${FONT}`; ctx.fillStyle = color; ctx.textAlign = align;
  if (maxW) { let t = s; while (t.length > 1 && ctx.measureText(t).width > maxW) t = t.slice(0, -1); if (t !== s) t = t.slice(0, -1) + '…'; ctx.fillText(t, x, y); } else ctx.fillText(s, x, y);
}

export async function renderReceipt(o: Order, verifyUrl: string): Promise<HTMLCanvasElement> {
  const test = o.mode === 'test';
  const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#050508'; ctx.fillRect(0, 0, W, H);
  for (const [x, y, r, c] of [[W - 80, 60, 640, 'rgba(124,58,237,0.30)'], [60, H - 80, 600, 'rgba(217,119,6,0.20)']] as const) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, c); g.addColorStop(1, 'transparent'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  }
  const grad = ctx.createLinearGradient(PAD, 0, PAD + 380, 0); grad.addColorStop(0, '#c4b5fd'); grad.addColorStop(1, '#fbbf24');
  ctx.font = `800 56px ${FONT}`; ctx.fillStyle = grad; ctx.textAlign = 'left'; ctx.fillText('PRIMEPASS', PAD, PAD + 50);
  txt(ctx, 'PRIMEGRAMX × AURORA EMPIRE', PAD, PAD + 88, 20, '#a1a1aa', 600);
  txt(ctx, test ? 'DIGITAL RECEIPT' : 'OFFICIAL DIGITAL RECEIPT', W - PAD, PAD + 50, 26, '#f4f4f5', 700, 'right');
  txt(ctx, fmtDate(o.createdAt), W - PAD, PAD + 88, 22, '#a1a1aa', 500, 'right');

  let y = PAD + 140;
  if (test) {
    rr(ctx, PAD, y, W - PAD * 2, 96, 24); ctx.fillStyle = 'rgba(251,191,36,0.14)'; ctx.fill(); ctx.strokeStyle = 'rgba(251,191,36,0.6)'; ctx.lineWidth = 2; ctx.stroke();
    txt(ctx, 'TEST MODE · NO MONEY MOVED', W / 2, y + 42, 30, '#fbbf24', 800, 'center');
    txt(ctx, 'This receipt is not proof of payment.', W / 2, y + 76, 22, '#fcd34d', 500, 'center');
    y += 128;
  }

  rr(ctx, PAD, y, W - PAD * 2, 330, 32); ctx.fillStyle = 'rgba(255,255,255,0.05)'; ctx.fill(); ctx.strokeStyle = 'rgba(255,255,255,0.12)'; ctx.lineWidth = 2; ctx.stroke();
  txt(ctx, 'AMOUNT PAID', PAD + 40, y + 62, 20, '#a1a1aa', 700);
  txt(ctx, money(o.amount, o.currency), PAD + 40, y + 148, 84, '#f4f4f5', 800);
  if (o.currency === 'USD' && o.chargedKes) txt(ctx, `Charged as ${money(o.chargedKes, 'KES')} via M-Pesa`, PAD + 40, y + 192, 24, '#a1a1aa', 500);
  txt(ctx, o.title, PAD + 40, y + 250, 34, '#e4e4e7', 700, 'left', W - PAD * 2 - 80);
  if (o.milestone) txt(ctx, `Milestone ${o.milestone.index + 1} of ${o.milestone.of}: ${o.milestone.title}`, PAD + 40, y + 292, 24, '#c4b5fd', 600, 'left', W - PAD * 2 - 80);
  y += 370;

  const rows: [string, string][] = [
    ['Order reference', o.ref],
    [o.method === 'mpesa' ? 'M-Pesa receipt' : 'Paystack reference', o.providerRef ?? '—'],
    ['Paid with', o.method === 'mpesa' ? 'M-Pesa Express' : 'Card via Paystack'],
    ['Seller', `${o.sellerName}`],
    ['Seller ID', o.sellerId],
    ...(o.buyerPhone ? ([['Buyer phone', o.buyerPhone]] as [string, string][]) : []),
  ];
  rows.forEach(([k, v], i) => {
    const ry = y + i * 62;
    txt(ctx, k.toUpperCase(), PAD, ry, 19, '#71717a', 700);
    txt(ctx, v, W - PAD, ry, 26, k === 'Order reference' ? '#fbbf24' : '#f4f4f5', 700, 'right', 560);
    ctx.strokeStyle = 'rgba(255,255,255,0.07)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(PAD, ry + 22); ctx.lineTo(W - PAD, ry + 22); ctx.stroke();
  });
  y += rows.length * 62 + 30;

  // QR
  const qr = qrcode(0, 'L'); qr.addData(verifyUrl); qr.make();
  const n = qr.getModuleCount(); const size = 300; const cell = Math.floor(size / (n + 8)); const qs = cell * (n + 8);
  const qx = PAD, qy = y;
  rr(ctx, qx, qy, qs, qs, 24); ctx.fillStyle = '#fff'; ctx.fill();
  ctx.fillStyle = '#0a0a12';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) ctx.fillRect(qx + (c + 4) * cell, qy + (r + 4) * cell, cell, cell);
  const tx = qx + qs + 40;
  txt(ctx, 'SCAN TO VIEW THIS RECEIPT', tx, qy + 56, 22, '#c4b5fd', 800);
  const lines = test
    ? ['Opens a page showing the details above', 'and a TEST MODE warning.']
    : ['Opens the details above. Confirm the', `${o.method === 'mpesa' ? 'M-Pesa' : 'Paystack'} reference in your own statement.`];
  lines.forEach((l, i) => txt(ctx, l, tx, qy + 100 + i * 34, 23, '#d4d4d8', 500, 'left', W - PAD - tx));
  rr(ctx, tx, qy + 190, 300, 56, 28); ctx.fillStyle = test ? 'rgba(251,191,36,0.14)' : 'rgba(167,139,250,0.16)'; ctx.fill();
  txt(ctx, test ? 'SIMULATED' : 'REFERENCE ON FILE', tx + 150, qy + 227, 21, test ? '#fbbf24' : '#c4b5fd', 800, 'center');

  ctx.strokeStyle = 'rgba(255,255,255,0.12)'; ctx.beginPath(); ctx.moveTo(PAD, H - 110); ctx.lineTo(W - PAD, H - 110); ctx.stroke();
  txt(ctx, 'Receipt codes catch accidental changes. They are not a signature or a bank statement.', PAD, H - 66, 18, '#71717a', 500);
  txt(ctx, 'PrimePass · primegramx.co.ke', W - PAD, H - 34, 18, '#71717a', 600, 'right');
  return canvas;
}

export async function downloadReceipt(o: Order, base?: string): Promise<void> {
  const canvas = await renderReceipt(o, await receiptUrl(o, base));
  const blob = await new Promise<Blob>((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error('PNG failed'))), 'image/png'));
  const name = `primepass-receipt-${o.ref}.png`;
  if (!Capacitor.isNativePlatform()) {
    const file = new File([blob], name, { type: 'image/png' });
    if (navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file], title: 'PrimePass receipt' }); return; } catch (e) { if ((e as Error).name === 'AbortError') return; }
    }
  }
  await saveBlob(blob, name, 'PrimePass receipt');
}

/** SVG path-free QR for on-screen use. */
export function qrSvg(text: string, px = 200): string {
  const qr = qrcode(0, 'M'); qr.addData(text); qr.make();
  const n = qr.getModuleCount(); const m = 3;
  let d = '';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += `M${c + m} ${r + m}h1v1h-1z`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n + m * 2} ${n + m * 2}" width="${px}" height="${px}" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#fff"/><path d="${d}" fill="#0a0a12"/></svg>`;
}
