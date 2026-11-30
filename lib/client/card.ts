/**
 * Draws the 1080x1920 Status card on a canvas, entirely on the phone.
 * Key content stays between y=170 and y=1760, clear of Status and TikTok controls.
 */
import type { DropId } from "../drops";
import { readable } from "./share";

export type Theme = "classic" | "matatu" | "letter" | "neon" | "midnight" | "crown";

export const THEMES: ReadonlyArray<{ id: Theme; name: string; drop: DropId | null }> = [
  { id: "classic", name: "Aurora", drop: null },
  { id: "matatu", name: "Matatu Nights", drop: "matatu" },
  { id: "letter", name: "Love Letter", drop: "letter" },
  { id: "neon", name: "Neon Blue", drop: "neon" },
  { id: "midnight", name: "Midnight", drop: "midnight" },
  { id: "crown", name: "Finale Crown", drop: "crown" },
];

export type CardContent =
  | { kind: "invite" }
  | { kind: "got" }
  | { kind: "count"; admirers: number }
  | { kind: "sent" }
  | { kind: "reply"; note: string; reply: string }
  | { kind: "report"; rows: ReadonlyArray<readonly [string, string]> };

export interface CardOptions {
  content: CardContent;
  theme: Theme;
  /** The link in the QR code and under it. */
  link: string;
  /** Marks cards made from sample data. */
  example?: boolean;
}

const W = 1080;
const H = 1920;
const PINK = "#FF2D55";
const VIOLET = "#7C3AED";
const NEON = "#00D4FF";
const NIGHT = "#0A0A0A";
const PAPER = "#FFE9EF";
const INK = "#1E0B2B";
const BODY = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

interface Palette {
  text: string;
  soft: string;
  accent: string;
  paper: string;
  onPaper: string;
}

type Ctx = CanvasRenderingContext2D;

function roundRect(c: Ctx, x: number, y: number, w: number, h: number, r: number) {
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}

function heart(c: Ctx, x: number, y: number, size: number, fill: string, alpha = 1, tilt = 0) {
  c.save();
  c.translate(x, y);
  c.rotate(tilt);
  c.scale(size / 100, size / 100);
  c.globalAlpha = alpha;
  c.fillStyle = fill;
  c.beginPath();
  c.moveTo(0, 38);
  c.bezierCurveTo(-62, -4, -44, -52, -18, -44);
  c.bezierCurveTo(-8, -41, -2, -32, 0, -24);
  c.bezierCurveTo(2, -32, 8, -41, 18, -44);
  c.bezierCurveTo(44, -52, 62, -4, 0, 38);
  c.fill();
  c.restore();
}

function glow(c: Ctx, x: number, y: number, radius: number, colour: string, alpha: number) {
  const g = c.createRadialGradient(x, y, 0, x, y, radius);
  g.addColorStop(0, colour);
  g.addColorStop(1, "rgba(0,0,0,0)");
  c.save();
  c.globalAlpha = alpha;
  c.fillStyle = g;
  c.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  c.restore();
}

/** Same "random" scatter every time, so a card looks identical when drawn again. */
function scatter(seed: number) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
}

function background(c: Ctx, theme: Theme): Palette {
  const next = scatter(11);
  const dark: Palette = { text: "#FFFFFF", soft: "#E4D8F0", accent: PINK, paper: PAPER, onPaper: INK };
  c.fillStyle = NIGHT;
  c.fillRect(0, 0, W, H);

  if (theme === "classic") {
    glow(c, 120, 220, 900, VIOLET, 0.75);
    glow(c, 1000, 760, 780, PINK, 0.5);
    glow(c, 200, 1750, 700, VIOLET, 0.45);
    for (let i = 0; i < 26; i++) {
      heart(c, next() * W, next() * H, 24 + next() * 62, i % 3 ? PINK : "#B58BFF", 0.12 + next() * 0.25, next() - 0.5);
    }
    return dark;
  }
  if (theme === "matatu") {
    c.save();
    c.translate(W / 2, H / 2);
    c.rotate(-0.35);
    const bands = [VIOLET, NIGHT, PINK, NIGHT, NEON, NIGHT];
    for (let i = -14; i < 14; i++) {
      c.fillStyle = bands[((i % bands.length) + bands.length) % bands.length];
      c.fillRect(-W * 1.5, i * 105, W * 3, 105);
    }
    c.restore();
    // A dark panel keeps the words readable over the stripes.
    c.fillStyle = "rgba(10,10,10,0.86)";
    roundRect(c, 48, 130, W - 96, H - 260, 56);
    c.fill();
    c.strokeStyle = NEON;
    c.lineWidth = 8;
    c.stroke();
    return { ...dark, accent: NEON };
  }
  if (theme === "letter") {
    c.fillStyle = PAPER;
    c.fillRect(0, 0, W, H);
    c.strokeStyle = "rgba(124,58,237,0.16)";
    c.lineWidth = 3;
    for (let y = 150; y < H; y += 82) {
      c.beginPath();
      c.moveTo(0, y);
      c.lineTo(W, y);
      c.stroke();
    }
    for (let i = 0; i < 14; i++) heart(c, next() * W, next() * H, 30 + next() * 50, PINK, 0.2, next() - 0.5);
    return { text: INK, soft: "#4A2A66", accent: "#D4103A", paper: "#FFFFFF", onPaper: INK };
  }
  if (theme === "neon") {
    glow(c, W / 2, 500, 900, NEON, 0.28);
    c.strokeStyle = NEON;
    for (let i = 0; i < 4; i++) {
      c.globalAlpha = 0.65 - i * 0.15;
      c.lineWidth = 6;
      roundRect(c, 36 + i * 22, 36 + i * 22, W - 72 - i * 44, H - 72 - i * 44, 70);
      c.stroke();
    }
    c.globalAlpha = 1;
    return { ...dark, accent: NEON };
  }
  if (theme === "midnight") {
    const g = c.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, "#07041A");
    g.addColorStop(1, "#26104A");
    c.fillStyle = g;
    c.fillRect(0, 0, W, H);
    for (let i = 0; i < 220; i++) {
      c.globalAlpha = 0.2 + next() * 0.7;
      c.fillStyle = i % 9 ? "#FFFFFF" : NEON;
      c.beginPath();
      c.arc(next() * W, next() * H, 1 + next() * 3.5, 0, Math.PI * 2);
      c.fill();
    }
    c.globalAlpha = 1;
    return { ...dark, accent: "#FF7C98" };
  }
  // crown
  glow(c, W / 2, 260, 1000, VIOLET, 0.9);
  glow(c, W / 2, 1650, 800, PINK, 0.55);
  c.fillStyle = PINK;
  c.beginPath();
  [[390, 190], [390, 90], [465, 150], [540, 60], [615, 150], [690, 90], [690, 190]].forEach(([x, y], i) =>
    i ? c.lineTo(x, y) : c.moveTo(x, y),
  );
  c.closePath();
  c.fill();
  for (let i = 0; i < 30; i++) heart(c, next() * W, next() * H, 18 + next() * 34, i % 2 ? PINK : NEON, 0.35, next() - 0.5);
  return { ...dark, accent: "#FF7C98" };
}

function wrap(c: Ctx, text: string, width: number): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split("\n")) {
    let line = "";
    for (let word of paragraph.split(/\s+/)) {
      // Break a single word that is wider than the card.
      while (c.measureText(word).width > width && word.length > 1) {
        let cut = word.length - 1;
        while (cut > 1 && c.measureText(word.slice(0, cut)).width > width) cut--;
        if (line) lines.push(line);
        line = "";
        lines.push(word.slice(0, cut));
        word = word.slice(cut);
      }
      const tried = line ? `${line} ${word}` : word;
      if (c.measureText(tried).width > width && line) {
        lines.push(line);
        line = word;
      } else line = tried;
    }
    lines.push(line);
  }
  return lines;
}

/** Draws centred text, shrinking it until it fits. Returns the y below the last line. */
function block(
  c: Ctx,
  text: string,
  opts: { y: number; size: number; font: string; weight?: number; colour: string; maxLines: number; width?: number; lead?: number },
): number {
  const width = opts.width ?? 900;
  let size = opts.size;
  let lines: string[] = [];
  for (; size >= 26; size -= 4) {
    c.font = `${opts.weight ?? 400} ${size}px ${opts.font}`;
    lines = wrap(c, text, width);
    if (lines.length <= opts.maxLines) break;
  }
  const lead = size * (opts.lead ?? 1.18);
  c.fillStyle = opts.colour;
  c.textAlign = "center";
  c.textBaseline = "top";
  lines.slice(0, opts.maxLines).forEach((line, i) => c.fillText(line, W / 2, opts.y + i * lead));
  return opts.y + Math.min(lines.length, opts.maxLines) * lead;
}

const TILT = -0.035;

/** A folded note with unreadable writing and a heart seal. */
function sealedNote(c: Ctx, y: number, h: number, palette: Palette) {
  const x = 150;
  const w = W - 300;
  c.save();
  c.translate(W / 2, y + h / 2);
  c.rotate(TILT);
  c.translate(-W / 2, -(y + h / 2));
  c.shadowColor = "rgba(0,0,0,0.45)";
  c.shadowBlur = 50;
  c.shadowOffsetY = 24;
  c.fillStyle = palette.paper;
  roundRect(c, x, y, w, h, 34);
  c.fill();
  c.shadowColor = "transparent";

  // Soft smudges where words would be. A shadow drawn far from its shape blurs on every phone.
  const next = scatter(5);
  const far = 3000;
  c.shadowColor = "rgba(30,11,43,0.55)";
  c.shadowBlur = 22;
  // Shadow offsets ignore the tilt, so turn the offset by the same angle.
  c.shadowOffsetX = far * Math.cos(TILT);
  c.shadowOffsetY = far * Math.sin(TILT);
  c.fillStyle = "#000";
  const rows = Math.floor((h - 90) / 62);
  for (let row = 0; row < rows; row++) {
    let at = x + 60;
    const end = x + w - 60 - (row === rows - 1 ? 260 : 0);
    while (at < end - 40) {
      const word = Math.min(50 + next() * 130, end - at);
      roundRect(c, at - far, y + 52 + row * 62, word, 24, 12);
      c.fill();
      at += word + 26;
    }
  }
  c.restore();
  heart(c, W - 215, y + h - 16, 170, PINK, 1, 0.18);
  heart(c, W - 215, y + h - 22, 62, "#FFFFFF", 0.9, 0.18);
}

async function qr(c: Ctx, link: string, x: number, y: number, size: number) {
  const { default: QRCode } = await import("qrcode");
  const code = QRCode.create(link, { errorCorrectionLevel: "M" });
  const count = code.modules.size;
  // Four blank squares around the code, which scanners need.
  const cell = Math.floor(size / (count + 8));
  const drawn = cell * count;
  const inset = Math.floor((size - drawn) / 2);
  c.fillStyle = "#FFFFFF";
  roundRect(c, x, y, size, size, 36);
  c.fill();
  c.fillStyle = INK;
  for (let row = 0; row < count; row++) {
    for (let col = 0; col < count; col++) {
      if (code.modules.get(row, col)) c.fillRect(x + inset + col * cell, y + inset + row * cell, cell, cell);
    }
  }
}

function displayFont(): string {
  const family = getComputedStyle(document.documentElement).getPropertyValue("--font-display").trim();
  return family ? `${family}, cursive` : "cursive";
}

export async function drawCard(canvas: HTMLCanvasElement, options: CardOptions): Promise<void> {
  const display = displayFont();
  await Promise.all([document.fonts?.load(`400 100px ${display}`).catch(() => [])]);

  canvas.width = W;
  canvas.height = H;
  const c = canvas.getContext("2d");
  if (!c) throw new Error("This browser can't draw the card.");

  const p = background(c, options.theme);
  const { content } = options;

  block(c, "Aurora Crush", { y: 215, size: 46, font: display, colour: p.accent, maxLines: 1 });

  const headline = (text: string, y = 320, size = 112, maxLines = 3) =>
    block(c, text, { y, size, font: display, colour: p.text, maxLines, width: 920, lead: 1.14 });
  const sub = (text: string, y: number, colour = p.soft, size = 52) =>
    block(c, text, { y, size, font: BODY, weight: 700, colour, maxLines: 2 });

  switch (content.kind) {
    case "invite": {
      const end = headline("Send me an anonymous crush confession 👻");
      sub("No login. Your name stays out of it.", end + 14, p.soft, 44);
      sealedNote(c, 900, 290, p);
      break;
    }
    case "got": {
      const end = headline("Someone has a crush on me 👀");
      sub("Send yours", end + 24, p.accent, 76);
      sealedNote(c, 880, 310, p);
      break;
    }
    case "count": {
      block(c, String(content.admirers), { y: 420, size: 440, font: display, colour: p.accent, maxLines: 1 });
      const end = headline(content.admirers === 1 ? "secret admirer 🔥" : "secret admirers 🔥", 790, 96, 2);
      sub("Are you one of them? Send yours.", end + 30);
      break;
    }
    case "sent": {
      const end = headline("I just sent a secret crush note 🤫");
      sub("Make your link. See who writes to you.", end + 24, p.soft, 46);
      sealedNote(c, 900, 290, p);
      break;
    }
    case "reply": {
      headline("My admirer said", 300, 76, 1);
      c.fillStyle = p.paper;
      roundRect(c, 110, 440, W - 220, 360, 36);
      c.fill();
      // Centred in the paper, however short the note is.
      const quote = `“${content.note}”`;
      c.font = `600 58px ${BODY}`;
      const rows = Math.min(wrap(c, quote, 760).length, 5);
      block(c, quote, { y: 620 - (rows * 58 * 1.18) / 2, size: 58, font: BODY, weight: 600, colour: p.onPaper, maxLines: 5, width: 760 });
      sub("My reply", 850, p.accent, 46);
      block(c, content.reply, { y: 920, size: 68, font: display, colour: p.text, maxLines: 4, width: 900 });
      break;
    }
    case "report": {
      headline("My crush report", 310, 96, 1);
      content.rows.slice(0, 5).forEach(([label, value], i) => {
        const y = 480 + i * 142;
        c.fillStyle = p.paper;
        roundRect(c, 120, y, W - 240, 118, 30);
        c.fill();
        c.textBaseline = "middle";
        c.fillStyle = p.onPaper;
        c.textAlign = "left";
        c.font = `600 42px ${BODY}`;
        c.fillText(label, 160, y + 60);
        c.textAlign = "right";
        c.font = `400 52px ${display}`;
        c.fillText(value, W - 160, y + 60, 400);
      });
      break;
    }
  }

  await qr(c, options.link, (W - 360) / 2, 1230, 360);
  block(c, readable(options.link), { y: 1624, size: 50, font: BODY, weight: 800, colour: p.text, maxLines: 2, width: 940 });
  block(c, "For fun only. 18+. Be kind.", { y: 1738, size: 32, font: BODY, weight: 500, colour: p.soft, maxLines: 1 });

  if (options.example) {
    c.save();
    c.translate(W - 190, 160);
    c.rotate(0.18);
    c.fillStyle = NEON;
    roundRect(c, -140, -42, 280, 84, 42);
    c.fill();
    c.fillStyle = NIGHT;
    c.font = `800 42px ${BODY}`;
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.fillText("Example", 0, 2);
    c.restore();
  }
}

export async function cardBlob(options: CardOptions): Promise<Blob> {
  const canvas = document.createElement("canvas");
  await drawCard(canvas, options);
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Couldn't save the picture."))), "image/png"),
  );
}
