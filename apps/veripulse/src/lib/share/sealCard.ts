// Renders the "VeriPulse Authenticity Seal": a 1080×1350 PNG made for WhatsApp Status, X and Primegram X.
// It's a separate image that points to the certificate. The original media file is never altered (that would change
// its hash), so the person receiving it can still verify the original against the certificate.

import type { LedgerProof } from "../ledger";
import { qrCanvas } from "./qr";

const W = 1080;
const H = 1350;
const SHIELD = "M256 92 L392 144 V252 C392 340 334 400 256 428 C178 400 120 340 120 252 V144 Z";
const PULSE = "M160 268 H210 L232 220 L262 316 L288 244 L304 268 H352";
const FONT = `-apple-system, BlinkMacSystemFont, "SF Pro Display", "Inter", "Segoe UI", Roboto, sans-serif`;
const MONO = `ui-monospace, "SF Mono", Menlo, Consolas, monospace`;

function rounded(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

function drawLogo(ctx: CanvasRenderingContext2D, x: number, y: number, size: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / 512, size / 512);
  ctx.fillStyle = "#0d0d10";
  rounded(ctx, 0, 0, 512, 512, 112);
  ctx.fill();
  const g = ctx.createLinearGradient(0, 0, 512, 512);
  g.addColorStop(0, "#10b981");
  g.addColorStop(1, "#06b6d4");
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.strokeStyle = g;
  ctx.lineWidth = 26;
  ctx.stroke(new Path2D(SHIELD));
  ctx.strokeStyle = "#f5f5f7";
  ctx.lineWidth = 22;
  ctx.stroke(new Path2D(PULSE));
  ctx.restore();
}

async function loadImage(src: Blob | string): Promise<ImageBitmap | HTMLImageElement | null> {
  try {
    if (src instanceof Blob) return await createImageBitmap(src);
    const img = new Image();
    img.src = src;
    await img.decode();
    return img;
  } catch {
    return null;
  }
}

function drawCover(ctx: CanvasRenderingContext2D, img: ImageBitmap | HTMLImageElement, x: number, y: number, w: number, h: number) {
  const iw = img.width;
  const ih = img.height;
  const s = Math.max(w / iw, h / ih);
  const dw = iw * s;
  const dh = ih * s;
  ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
}

function drawWave(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, seed: string) {
  const bars = 56;
  const gap = w / bars;
  const g = ctx.createLinearGradient(0, y + h, 0, y);
  g.addColorStop(0, "#10b981");
  g.addColorStop(1, "#06b6d4");
  ctx.fillStyle = g;
  for (let i = 0; i < bars; i++) {
    const v = parseInt(seed.slice((i * 2) % 62, ((i * 2) % 62) + 2), 16) / 255;
    const bh = Math.max(10, h * (0.15 + 0.85 * v * Math.sin((i / bars) * Math.PI)));
    rounded(ctx, x + i * gap + gap * 0.2, y + (h - bh) / 2, gap * 0.6, bh, gap * 0.3);
    ctx.fill();
  }
}

export interface SealInput {
  proof: LedgerProof;
  url: string;
  /** Photo bytes or a data URL thumbnail. Omit for audio/files. */
  image?: Blob | string;
}

export async function renderSealCard({ proof, url, image }: SealInput): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;

  // background
  ctx.fillStyle = "#050505";
  ctx.fillRect(0, 0, W, H);
  for (const [cx, cy, r, color] of [
    [140, 120, 620, "rgba(16,185,129,0.20)"],
    [980, 700, 560, "rgba(6,182,212,0.16)"],
    [400, 1300, 500, "rgba(245,158,11,0.10)"],
  ] as const) {
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
    g.addColorStop(0, color);
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }

  // glass panel
  const px = 56;
  const py = 56;
  const pw = W - 112;
  const ph = H - 112;
  ctx.fillStyle = "rgba(255,255,255,0.05)";
  rounded(ctx, px, py, pw, ph, 56);
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.12)";
  ctx.lineWidth = 2;
  ctx.stroke();

  // header
  drawLogo(ctx, px + 48, py + 44, 84);
  ctx.fillStyle = "#f5f5f7";
  ctx.font = `600 40px ${FONT}`;
  ctx.textBaseline = "alphabetic";
  ctx.fillText("VeriPulse", px + 152, py + 92);
  ctx.fillStyle = "rgba(255,255,255,0.45)";
  ctx.font = `600 18px ${FONT}`;
  ctx.fillText("AUTHENTICITY SEAL", px + 154, py + 120);

  // verified pill
  const pill = proof.liveCapture ? "VERIFIED BY VERIPULSE" : "SEALED WITH VERIPULSE";
  ctx.font = `700 22px ${FONT}`;
  const pwid = ctx.measureText(pill).width + 64;
  const pxx = px + pw - 48 - pwid;
  ctx.fillStyle = "rgba(16,185,129,0.14)";
  rounded(ctx, pxx, py + 58, pwid, 52, 26);
  ctx.fill();
  ctx.strokeStyle = "rgba(16,185,129,0.6)";
  ctx.stroke();
  ctx.fillStyle = "#10b981";
  ctx.fillText(pill, pxx + 32, py + 92);

  // media
  const mx = px + 48;
  const my = py + 168;
  const mw = pw - 96;
  const mh = 560;
  ctx.save();
  rounded(ctx, mx, my, mw, mh, 36);
  ctx.clip();
  ctx.fillStyle = "#0d0d10";
  ctx.fillRect(mx, my, mw, mh);
  const img = image ? await loadImage(image) : null;
  if (img) drawCover(ctx, img, mx, my, mw, mh);
  else drawWave(ctx, mx + 60, my + 120, mw - 120, mh - 240, proof.sha256);
  ctx.restore();
  ctx.strokeStyle = "rgba(255,255,255,0.12)";
  rounded(ctx, mx, my, mw, mh, 36);
  ctx.stroke();

  if (proof.liveCapture) {
    const label = "LIVE CAPTURE · DEVICE-SIGNED";
    ctx.font = `700 20px ${FONT}`;
    const lw = ctx.measureText(label).width + 48;
    ctx.fillStyle = "rgba(5,5,5,0.72)";
    rounded(ctx, mx + 24, my + mh - 72, lw, 48, 24);
    ctx.fill();
    ctx.strokeStyle = "rgba(245,158,11,0.7)";
    ctx.stroke();
    ctx.fillStyle = "#f59e0b";
    ctx.fillText(label, mx + 48, my + mh - 41);
  }

  // details
  const dy = my + mh + 72;
  ctx.fillStyle = "rgba(255,255,255,0.45)";
  ctx.font = `600 18px ${FONT}`;
  ctx.fillText("PROOF ID", mx, dy);
  const idGrad = ctx.createLinearGradient(mx, 0, mx + 480, 0);
  idGrad.addColorStop(0, "#10b981");
  idGrad.addColorStop(1, "#06b6d4");
  ctx.fillStyle = idGrad;
  ctx.font = `700 56px ${MONO}`;
  ctx.fillText(proof.id, mx, dy + 62);

  ctx.fillStyle = "rgba(255,255,255,0.45)";
  ctx.font = `600 18px ${FONT}`;
  ctx.fillText("SHA-256 FINGERPRINT", mx, dy + 122);
  ctx.fillStyle = "rgba(245,245,247,0.85)";
  ctx.font = `500 21px ${MONO}`;
  ctx.fillText(proof.sha256.slice(0, 32), mx, dy + 156);
  ctx.fillText(proof.sha256.slice(32), mx, dy + 186);

  ctx.fillStyle = "rgba(255,255,255,0.45)";
  ctx.font = `600 18px ${FONT}`;
  ctx.fillText("SIGNED", mx, dy + 240);
  ctx.fillStyle = "rgba(245,245,247,0.85)";
  ctx.font = `500 24px ${FONT}`;
  ctx.fillText(new Date(proof.capturedAt).toUTCString().replace("GMT", "UTC"), mx, dy + 274);

  // QR
  const qs = 260;
  const qx = px + pw - 48 - qs;
  const qy = dy - 28;
  ctx.fillStyle = "#ffffff";
  rounded(ctx, qx - 14, qy - 14, qs + 28, qs + 28, 24);
  ctx.fill();
  ctx.drawImage(await qrCanvas(url, qs), qx, qy, qs, qs);
  ctx.fillStyle = "rgba(255,255,255,0.6)";
  ctx.font = `600 18px ${FONT}`;
  ctx.textAlign = "center";
  ctx.fillText("Scan to verify the original", qx + qs / 2, qy + qs + 46);
  ctx.textAlign = "left";

  // footer
  ctx.fillStyle = "rgba(255,255,255,0.4)";
  ctx.font = `500 18px ${FONT}`;
  const shortUrl = url.split("#")[0];
  ctx.fillText(shortUrl.length > 70 ? `${shortUrl.slice(0, 67)}…` : shortUrl, mx, py + ph - 40);

  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("PNG export failed"))), "image/png"));
}
