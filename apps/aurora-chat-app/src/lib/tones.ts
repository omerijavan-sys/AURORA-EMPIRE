// Notification tones and call ringtones, made with Web Audio so there are no sound files to load.
// Web push can't pick a sound (the phone uses its own), so these play while Aurora Chat is open.
import { prefs } from "./prefs";

type Note = [freq: number, start: number, length: number, type?: OscillatorType];

/** Message tones: a few notes each. "none" is silent. */
export const TONES: Record<string, { label: string; notes: Note[] }> = {
  aurora: { label: "Aurora", notes: [[880, 0, 0.12], [1318.5, 0.09, 0.22]] },
  pop: { label: "Pop", notes: [[620, 0, 0.07, "triangle"], [930, 0.05, 0.1, "triangle"]] },
  chord: { label: "Chord", notes: [[523.3, 0, 0.35], [659.3, 0, 0.35], [784, 0, 0.35]] },
  ripple: { label: "Ripple", notes: [[1046.5, 0, 0.08], [1174.7, 0.07, 0.08], [1318.5, 0.14, 0.08], [1568, 0.21, 0.18]] },
  drum: { label: "Ngoma", notes: [[180, 0, 0.12, "triangle"], [240, 0.13, 0.12, "triangle"], [180, 0.26, 0.16, "triangle"]] },
  none: { label: "None", notes: [] },
};

/** Ringtones: one pattern of notes, repeated every `every` seconds. */
export const RINGTONES: Record<string, { label: string; notes: Note[]; every: number }> = {
  classic: { label: "Classic", notes: [[660, 0, 0.45], [880, 0, 0.45]], every: 1 },
  marimba: { label: "Marimba", notes: [[784, 0, 0.18, "triangle"], [988, 0.2, 0.18, "triangle"], [1175, 0.4, 0.3, "triangle"]], every: 1.6 },
  pulse: { label: "Pulse", notes: [[740, 0, 0.12, "square"], [740, 0.2, 0.12, "square"], [740, 0.4, 0.12, "square"]], every: 1.4 },
  savanna: { label: "Savanna", notes: [[523.3, 0, 0.25], [659.3, 0.25, 0.25], [784, 0.5, 0.25], [659.3, 0.75, 0.35]], every: 2 },
  none: { label: "Silent", notes: [], every: 1 },
};

let shared: AudioContext | null = null;
const audio = () => {
  if (!shared || shared.state === "closed") shared = new AudioContext();
  if (shared.state === "suspended") void shared.resume();
  return shared;
};

function schedule(ac: AudioContext, out: AudioNode, notes: Note[], at: number, volume: number) {
  for (const [freq, start, length, type = "sine"] of notes) {
    const o = ac.createOscillator();
    const g = ac.createGain();
    o.type = type;
    o.frequency.value = freq;
    const t = at + start;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(volume, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + length);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + length + 0.05);
  }
}

/** Plays a message tone once. */
export function playTone(id: string): void {
  const tone = TONES[id] ?? TONES.aurora;
  if (!tone.notes.length) return;
  try {
    const ac = audio();
    schedule(ac, ac.destination, tone.notes, ac.currentTime + 0.01, 0.12);
  } catch { /* no audio here */ }
}

let lastAlert = 0;
/** A new message arrived while the app is open: tone and a short buzz, at most once a second. */
export function messageAlert(group: boolean): void {
  const now = Date.now();
  if (now - lastAlert < 1000) return;
  lastAlert = now;
  const p = prefs();
  playTone(group ? p.groupTone : p.messageTone);
  if (p.vibrate) navigator.vibrate?.(group ? [40] : [60, 60, 60]);
}

/**
 * The call ring. Incoming calls use the chosen ringtone; outgoing calls (the ring you hear while
 * waiting) are always the same low tone.
 */
export function ringtone(dir: "in" | "out", id = prefs().ringtone): { stop(): void } {
  const pattern = dir === "out" ? { notes: [[440, 0, 1.2], [480, 0, 1.2]] as Note[], every: 3 } : (RINGTONES[id] ?? RINGTONES.classic);
  if (!pattern.notes.length) {
    if (dir === "in" && prefs().vibrate) navigator.vibrate?.([400, 300, 400]);
    return { stop: () => navigator.vibrate?.(0) };
  }
  try {
    const ac = new AudioContext();
    const out = ac.createGain();
    out.connect(ac.destination);
    let next = ac.currentTime + 0.05;
    const fill = () => {
      while (next < ac.currentTime + 2) {
        schedule(ac, out, pattern.notes, next, dir === "in" ? 0.09 : 0.05);
        next += pattern.every;
      }
      if (dir === "in" && prefs().vibrate) navigator.vibrate?.([300, 200, 300]);
    };
    fill();
    const t = setInterval(fill, 1000);
    let stopped = false;
    return {
      stop: () => {
        if (stopped) return;
        stopped = true;
        clearInterval(t);
        navigator.vibrate?.(0);
        if (ac.state !== "closed") void ac.close();
      },
    };
  } catch {
    return { stop: () => undefined };
  }
}

/** A short sample of a ringtone, for the picker. */
export function previewRingtone(id: string): void {
  const r = ringtone("in", id);
  setTimeout(r.stop, 2200);
}
