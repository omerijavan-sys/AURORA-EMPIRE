// Every sound is made on the phone with the Web Audio API, so there is nothing to download.

/** A wave-shaping table for a signal that arrives at half size: untouched up to 0.7, never past 0.98. */
export function softCeiling(points = 2049): Float32Array<ArrayBuffer> {
  const curve = new Float32Array(points);
  for (let i = 0; i < points; i++) {
    const level = ((i / (points - 1)) * 2 - 1) * 2;
    const size = Math.abs(level);
    curve[i] = Math.sign(level) * (size <= 0.7 ? size : 0.7 + 0.28 * Math.tanh((size - 0.7) / 0.28));
  }
  return curve;
}

let context: AudioContext | null = null;
let master: GainNode | null = null;
let noise: AudioBuffer | null = null;
let on = true;

export function setSound(value: boolean) {
  on = value;
  if (master && context) master.gain.setTargetAtTime(value ? 0.9 : 0, context.currentTime, 0.02);
}

/** Phones only allow sound after a touch, so this runs on the first one. */
export function wake(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!context) {
    const Maker = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Maker) return null;
    try {
      context = new Maker();
    } catch {
      return null;
    }
    // A limiter keeps the loud moments from crackling on small speakers.
    const limiter = context.createDynamicsCompressor();
    limiter.threshold.value = -10;
    limiter.ratio.value = 12;
    // The limiter lets very fast hits through, so a soft ceiling catches them before they can crackle.
    const trim = context.createGain();
    trim.gain.value = 0.5;
    const ceiling = context.createWaveShaper();
    ceiling.curve = softCeiling();
    limiter.connect(trim).connect(ceiling).connect(context.destination);
    master = context.createGain();
    master.gain.value = on ? 0.9 : 0;
    master.connect(limiter);
    noise = context.createBuffer(1, context.sampleRate, context.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  if (context.state === "suspended") void context.resume();
  return context;
}

interface Tone {
  at?: number;
  from: number;
  to?: number;
  length: number;
  volume: number;
  shape?: OscillatorType;
}

function tone({ at = 0, from, to, length, volume, shape = "sine" }: Tone) {
  const audio = wake();
  if (!audio || !master || !on) return;
  const start = audio.currentTime + at;
  const osc = audio.createOscillator();
  const gain = audio.createGain();
  osc.type = shape;
  osc.frequency.setValueAtTime(from, start);
  if (to) osc.frequency.exponentialRampToValueAtTime(to, start + length);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(volume, start + 0.006);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
  osc.connect(gain).connect(master);
  osc.start(start);
  osc.stop(start + length + 0.02);
}

function hiss({ at = 0, length, volume, filter, frequency, q = 1 }: { at?: number; length: number; volume: number; filter: BiquadFilterType; frequency: number; q?: number }) {
  const audio = wake();
  if (!audio || !master || !noise || !on) return;
  const start = audio.currentTime + at;
  const source = audio.createBufferSource();
  source.buffer = noise;
  source.loop = true;
  const shape = audio.createBiquadFilter();
  shape.type = filter;
  shape.frequency.value = frequency;
  shape.Q.value = q;
  const gain = audio.createGain();
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(volume, start + 0.005);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
  source.connect(shape).connect(gain).connect(master);
  source.start(start, Math.random() * 0.5);
  source.stop(start + length + 0.02);
}

export const sounds = {
  tap: () => tone({ from: 520, to: 880, length: 0.08, volume: 0.25, shape: "triangle" }),
  /** The bottle passing a player. Higher as it slows. */
  tick: (pitch = 1) => {
    tone({ from: 1500 * pitch, to: 700 * pitch, length: 0.045, volume: 0.32, shape: "square" });
    hiss({ length: 0.025, volume: 0.18, filter: "highpass", frequency: 3000 });
  },
  /** The wheel's flapper on a peg. */
  clack: () => {
    tone({ from: 340, to: 120, length: 0.06, volume: 0.55, shape: "square" });
    hiss({ length: 0.04, volume: 0.4, filter: "bandpass", frequency: 1800, q: 3 });
  },
  /** A snare roll that swells for [seconds]. */
  drumroll(seconds: number) {
    for (let at = 0; at < seconds; ) {
      const p = at / seconds;
      hiss({ at, length: 0.07, volume: 0.08 + 0.3 * p * p, filter: "bandpass", frequency: 1900, q: 0.7 });
      tone({ at, from: 190, to: 150, length: 0.05, volume: 0.04 + 0.12 * p, shape: "triangle" });
      at += 0.062 - 0.02 * p + (Math.round(at * 100) % 2) * 0.004;
    }
  },
  /** A card turning over. */
  flip() {
    hiss({ length: 0.18, volume: 0.26, filter: "bandpass", frequency: 900, q: 1.5 });
    hiss({ at: 0.08, length: 0.16, volume: 0.3, filter: "bandpass", frequency: 2600, q: 1.5 });
    tone({ at: 0.24, from: 660, to: 990, length: 0.12, volume: 0.22, shape: "triangle" });
  },
  /** Cymbal and bass drum: someone has been picked. */
  crash() {
    hiss({ length: 1.3, volume: 0.65, filter: "highpass", frequency: 4200 });
    hiss({ length: 0.5, volume: 0.35, filter: "bandpass", frequency: 800 });
    tone({ from: 150, to: 38, length: 0.55, volume: 0.9 });
  },
  boom: () => tone({ from: 110, to: 30, length: 0.8, volume: 0.9 }),
  fanfare() {
    [523, 659, 784, 1047].forEach((f, i) => {
      tone({ at: i * 0.09, from: f, length: i === 3 ? 0.6 : 0.16, volume: 0.28, shape: "sawtooth" });
      tone({ at: i * 0.09, from: f / 2, length: i === 3 ? 0.6 : 0.16, volume: 0.2, shape: "square" });
    });
  },
  cheer() {
    for (let i = 0; i < 26; i++) {
      hiss({ at: Math.random() * 0.9, length: 0.18 + Math.random() * 0.4, volume: 0.1, filter: "bandpass", frequency: 700 + Math.random() * 2400, q: 2 });
    }
  },
  buzzer() {
    [0, 0.28].forEach((at) => {
      tone({ at, from: 150, to: 130, length: 0.24, volume: 0.5, shape: "sawtooth" });
      tone({ at, from: 157, to: 137, length: 0.24, volume: 0.4, shape: "square" });
    });
  },
  /** A sad trombone for the chicken. */
  womp() {
    [233, 220, 208, 185].forEach((f, i) => tone({ at: i * 0.26, from: f, to: f * 0.96, length: i === 3 ? 0.7 : 0.24, volume: 0.35, shape: "sawtooth" }));
  },
  count: (last = false) => tone({ from: last ? 1320 : 880, length: last ? 0.35 : 0.12, volume: 0.35, shape: "square" }),
  vote: () => tone({ from: 660, to: 990, length: 0.12, volume: 0.3, shape: "triangle" }),
};

export function buzz(pattern: number | number[]) {
  if (!on) return;
  try {
    navigator.vibrate?.(pattern);
  } catch {
    // Not every browser has it.
  }
}
