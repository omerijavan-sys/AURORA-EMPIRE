// The Dare Cam: the phone's camera is painted onto a canvas with the Aurora Dare mark and the words of
// the dare, and that canvas is what gets recorded. The video never leaves the phone unless it is shared.

export const VIDEO_SECONDS = 15;

export interface Format {
  mime: string;
  ext: "mp4" | "webm";
}

// MP4 first: WhatsApp and TikTok accept it everywhere.
const FORMATS: Format[] = [
  { mime: "video/mp4;codecs=avc1.42E01F,mp4a.40.2", ext: "mp4" },
  { mime: "video/mp4;codecs=avc1,mp4a", ext: "mp4" },
  { mime: "video/mp4", ext: "mp4" },
  { mime: "video/webm;codecs=vp8,opus", ext: "webm" },
  { mime: "video/webm;codecs=vp9,opus", ext: "webm" },
  { mime: "video/webm", ext: "webm" },
];

export function pickFormat(supports: (mime: string) => boolean): Format | null {
  return FORMATS.find((f) => supports(f.mime)) ?? null;
}

export function canRecord(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.MediaRecorder === "function" &&
    !!navigator.mediaDevices?.getUserMedia &&
    "captureStream" in HTMLCanvasElement.prototype
  );
}

export async function openCamera(facing: "user" | "environment"): Promise<{ stream: MediaStream; sound: boolean }> {
  const video: MediaTrackConstraints = { facingMode: facing, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } };
  try {
    return { stream: await navigator.mediaDevices.getUserMedia({ video, audio: { echoCancellation: true } }), sound: true };
  } catch (error) {
    // The camera alone is better than nothing when only the microphone is refused or missing.
    const stream = await navigator.mediaDevices.getUserMedia({ video }).catch(() => {
      throw error;
    });
    return { stream, sound: false };
  }
}

export function cameraProblem(error: unknown, secure: boolean): string {
  if (!secure) return "The camera only works on a secure link: https, or localhost on this computer.";
  const name = (error as Error | undefined)?.name;
  if (name === "NotAllowedError" || name === "SecurityError") return "Camera permission is off. Allow the camera for this site in your browser settings, then try again.";
  if (name === "NotFoundError" || name === "OverconstrainedError") return "No camera was found on this device.";
  if (name === "NotReadableError") return "Another app is using the camera. Close it and try again.";
  return "The camera did not start. Try again.";
}

/** Splits words into lines no wider than [width], with at most [max] lines. */
export function wrapLines(measure: (text: string) => number, text: string, width: number, max: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const longer = line ? `${line} ${word}` : word;
    if (measure(longer) <= width || !line) line = longer;
    else {
      lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  if (lines.length <= max) return lines;
  const kept = lines.slice(0, max);
  let last = kept[max - 1];
  while (last && measure(`${last}...`) > width) last = last.replace(/\s*\S+$/, "");
  kept[max - 1] = `${last}...`;
  return kept;
}

/** The address to print on the video, so people who see it can play. Private addresses are left off. */
export function publicSite(hostname: string, folder = ""): string | undefined {
  const host = hostname.toLowerCase().replace(/^www\./, "");
  const private_ = !host.includes(".") || host.startsWith("[") || /^[0-9.]+$/.test(host) || /\.(local|localhost|test)$/.test(host);
  return private_ ? undefined : host + folder;
}

export interface Overlay {
  name: string;
  colour: string;
  text: string;
  /** Seconds gone while recording, or null when not recording. */
  elapsed: number | null;
  mirror: boolean;
  /** Where to play, printed under the hashtag. */
  site?: string;
}

function roundBox(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}

/** One frame of the video: the camera filling the frame, then the mark, the name and the dare. */
export function drawFrame(c: CanvasRenderingContext2D, video: HTMLVideoElement | null, width: number, height: number, overlay: Overlay) {
  // All sizes are written for a frame 720 wide.
  const u = width / 720;
  c.fillStyle = "#0A0A0A";
  c.fillRect(0, 0, width, height);
  if (video && video.videoWidth) {
    const scale = Math.max(width / video.videoWidth, height / video.videoHeight);
    const w = video.videoWidth * scale;
    const h = video.videoHeight * scale;
    c.save();
    if (overlay.mirror) {
      c.translate(width, 0);
      c.scale(-1, 1);
    }
    c.drawImage(video, (width - w) / 2, (height - h) / 2, w, h);
    c.restore();
  }

  const shade = c.createLinearGradient(0, 0, 0, 260 * u);
  shade.addColorStop(0, "rgba(0,0,0,0.65)");
  shade.addColorStop(1, "rgba(0,0,0,0)");
  c.fillStyle = shade;
  c.fillRect(0, 0, width, 260 * u);

  c.textAlign = "left";
  c.textBaseline = "alphabetic";
  c.font = `${34 * u}px Bungee, Impact, sans-serif`;
  c.fillStyle = "#fff";
  c.fillText("AURORA", 36 * u, 72 * u);
  c.font = `${78 * u}px Bungee, Impact, sans-serif`;
  c.fillStyle = "#FF2D55";
  c.fillText("DARE", 40 * u, 150 * u);
  c.fillStyle = "#FFD700";
  c.fillText("DARE", 36 * u, 146 * u);

  if (overlay.elapsed !== null) {
    const left = Math.max(0, Math.ceil(VIDEO_SECONDS - overlay.elapsed));
    roundBox(c, width - 196 * u, 44 * u, 160 * u, 64 * u, 32 * u);
    c.fillStyle = "#ff0f2f";
    c.fill();
    if (Math.floor(overlay.elapsed * 2) % 2 === 0) {
      c.beginPath();
      c.arc(width - 160 * u, 76 * u, 12 * u, 0, Math.PI * 2);
      c.fillStyle = "#fff";
      c.fill();
    }
    c.fillStyle = "#fff";
    c.font = `${34 * u}px Bungee, Impact, sans-serif`;
    c.textAlign = "center";
    c.fillText(String(left), width - 96 * u, 89 * u);
    c.textAlign = "left";
    c.fillStyle = "#FFD700";
    c.fillRect(0, 0, width * Math.min(1, overlay.elapsed / VIDEO_SECONDS), 12 * u);
  }

  // The dare sits above the part of the screen that TikTok covers with its own buttons.
  c.font = `800 ${40 * u}px system-ui, -apple-system, Roboto, sans-serif`;
  const inner = width - 150 * u;
  const lines = wrapLines((t) => c.measureText(t).width, overlay.text, inner, 5);
  const boxHeight = (112 + lines.length * 52) * u;
  const top = height - 190 * u - boxHeight;
  roundBox(c, 36 * u, top, width - 72 * u, boxHeight, 30 * u);
  c.fillStyle = "rgba(10,10,10,0.78)";
  c.fill();
  c.lineWidth = 6 * u;
  c.strokeStyle = "#FF2D55";
  c.stroke();
  c.font = `${42 * u}px Bungee, Impact, sans-serif`;
  c.fillStyle = overlay.colour;
  c.fillText(overlay.name.toUpperCase(), 74 * u, top + 70 * u, inner);
  c.font = `800 ${40 * u}px system-ui, -apple-system, Roboto, sans-serif`;
  c.fillStyle = "#fff";
  lines.forEach((line, i) => c.fillText(line, 74 * u, top + (128 + i * 52) * u, inner));

  c.font = `${28 * u}px Bungee, Impact, sans-serif`;
  c.textAlign = "center";
  c.fillStyle = "rgba(255,255,255,0.85)";
  c.fillText("#AURORADARE", width / 2, height - 132 * u);
  if (overlay.site) {
    c.fillStyle = "#FFD700";
    c.font = `800 ${28 * u}px system-ui, -apple-system, Roboto, sans-serif`;
    c.fillText(`Play: ${overlay.site}`, width / 2, height - 90 * u, width - 72 * u);
  }
  c.textAlign = "left";
}
