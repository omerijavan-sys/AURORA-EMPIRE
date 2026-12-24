import type { Cut } from './engine/cinema';
import { rand } from './engine/kit';

const RATE = 48_000;

/** Something in the picture that makes a noise. force: 0 to 1. */
export interface Moment { at: number; kind: 'strike' | 'rumble' | 'ice' | 'crunch' | 'throw' | 'open' | 'pop' | 'ding' | 'sting'; force: number }

/** Decodes a voice recording without needing a tap first, unlike a playing AudioContext. */
export const decode = (bytes: ArrayBuffer) => new OfflineAudioContext(2, 1, RATE).decodeAudioData(bytes);

/**
 * Builds the whole soundtrack at once, off the clock: the voice, ticks while a
 * number counts, a whoosh on a whip pan, a noise for what happens in the picture
 * and quiet music under it all. The same
 * story always gives the same sound.
 */
export async function mixSound(voice: AudioBuffer | null, cuts: readonly Cut[], duration: number, music: { seed: number } | null, moments: readonly Moment[] = []): Promise<AudioBuffer> {
  const mix = new OfflineAudioContext(2, Math.ceil(duration * RATE), RATE);
  if (voice) {
    const source = new AudioBufferSourceNode(mix, { buffer: voice });
    source.connect(mix.destination);
    source.start(0);
  }
  const beep = (at: number, pitch: number, length: number, level: number, type: OscillatorType, to: AudioNode = mix.destination) => {
    if (at < 0 || at >= duration) return;
    const osc = new OscillatorNode(mix, { type, frequency: pitch });
    const gain = new GainNode(mix, { gain: 0 });
    gain.gain.setValueAtTime(level, at);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
    osc.connect(gain).connect(to);
    osc.start(at);
    osc.stop(at + length);
  };
  const noise = mix.createBuffer(1, RATE / 2, RATE);
  const data = noise.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = rand(i * 0.37) * 2 - 1;

  for (const cut of cuts) {
    if (cut.type === 'statInsert') {
      const from = cut.slow ?? cut.start;
      for (let k = 0; k < 9; k++) beep(Math.max(0, from + k * 0.09), 1500 + k * 60, 0.035, 0.09, 'square');
      beep(from + 0.84, 1760, 0.35, 0.12, 'sine');
    }
    if (cut.transition === 'whip') {
      const at = Math.max(0, cut.start - 0.14);
      const source = new AudioBufferSourceNode(mix, { buffer: noise });
      const band = new BiquadFilterNode(mix, { type: 'bandpass', frequency: 500, Q: 1.2 });
      band.frequency.setValueAtTime(500, at);
      band.frequency.exponentialRampToValueAtTime(3200, at + 0.16);
      band.frequency.exponentialRampToValueAtTime(600, at + 0.34);
      const gain = new GainNode(mix, { gain: 0 });
      gain.gain.setValueAtTime(0.001, at);
      gain.gain.linearRampToValueAtTime(0.28, at + 0.15);
      gain.gain.linearRampToValueAtTime(0.0001, at + 0.36);
      source.connect(band).connect(gain).connect(mix.destination);
      source.start(at);
      source.stop(at + 0.4);
    }
  }

  /** A tone that slides from one pitch to another. */
  const slide = (at: number, from: number, to: number, length: number, level: number, type: OscillatorType, wobble = 0) => {
    if (at < 0 || at + length >= duration) return;
    const osc = new OscillatorNode(mix, { type, frequency: from }), gain = new GainNode(mix, { gain: 0 });
    osc.frequency.setValueAtTime(from, at);
    osc.frequency.exponentialRampToValueAtTime(to, at + length * (wobble ? 0.45 : 1));
    for (let k = 1; k <= wobble; k++) osc.frequency.linearRampToValueAtTime(to * (1 + (k % 2 ? -0.16 : 0.13) / k), at + length * (0.45 + (0.55 * k) / wobble));
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.linearRampToValueAtTime(level, at + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
    osc.connect(gain).connect(mix.destination);
    osc.start(at);
    osc.stop(at + length);
  };
  const hiss = (at: number, length: number, type: BiquadFilterType, from: number, to: number, level: number) => {
    if (at < 0 || at + length >= duration) return;
    const source = new AudioBufferSourceNode(mix, { buffer: noise }), band = new BiquadFilterNode(mix, { type, frequency: from, Q: 0.9 }), gain = new GainNode(mix, { gain: 0 });
    band.frequency.setValueAtTime(from, at);
    band.frequency.exponentialRampToValueAtTime(to, at + length);
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.linearRampToValueAtTime(level, at + length * 0.2);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
    source.connect(band).connect(gain).connect(mix.destination);
    source.start(at);
    source.stop(at + length);
  };
  for (const { at, kind, force } of moments) {
    if (kind === 'strike') slide(at, 170 + 40 * force, 520 + 420 * force, 0.5 + 0.2 * force, 0.15, 'triangle', 6);
    else if (kind === 'rumble') { slide(at, 90, 42, 0.7, 0.3, 'sawtooth'); hiss(at, 0.45, 'lowpass', 500, 90, 0.35); }
    else if (kind === 'ice') [0, 0.06, 0.13].forEach((d, k) => beep(at + d, 2100 + k * 520, 0.28, 0.07, 'sine'));
    else if (kind === 'crunch') [0, 0.12, 0.27].forEach((d) => hiss(at + d, 0.07, 'highpass', 1800, 900, 0.22));
    else if (kind === 'throw') hiss(at, 0.3, 'bandpass', 700, 2600, 0.24);
    else if (kind === 'open') slide(at, 260, 620, 0.22, 0.07, 'triangle');
    else if (kind === 'pop') slide(at, 380, 900, 0.09, 0.1, 'sine');
    else if (kind === 'ding') { beep(at, 1568, 0.25, 0.08, 'sine'); beep(at + 0.13, 2093, 0.4, 0.08, 'sine'); }
    else if (kind === 'sting') { for (const f of [98, 116.5, 138.6]) { beep(at, f, 0.5, 0.09, 'sawtooth'); beep(at + 0.42, f * 0.944, 1.3, 0.1, 'sawtooth'); } }
  }

  if (music) {
    // A bouncy plucked loop, far below the voice, that fades with the last second.
    const bus = new GainNode(mix, { gain: 1 });
    bus.connect(mix.destination);
    bus.gain.setValueAtTime(1, Math.max(0, duration - 1.2));
    bus.gain.linearRampToValueAtTime(0.0001, duration);
    const beat = 60 / (108 + Math.floor(rand(music.seed) * 5) * 4) / 2;
    const root = 48 + Math.floor(rand(music.seed + 1) * 7);
    const chords = [[0, 4, 7], [7, 11, 14], [9, 12, 16], [5, 9, 12]];
    const hz = (note: number) => 440 * 2 ** ((note - 69) / 12);
    const steps = Math.floor(duration / beat);
    for (let i = 0; i < steps; i++) {
      const chord = chords[Math.floor(i / 8) % 4], at = i * beat;
      if (i % 4 === 0) beep(at, hz(root - 12 + chord[0]), beat * 2.4, 0.045, 'sine', bus);
      if (rand(music.seed + (i % 16) * 7) > 0.3) beep(at, hz(root + 12 + chord[Math.floor(rand(music.seed + (i % 16) * 3) * 3)]), beat * 1.5, 0.02, 'triangle', bus);
    }
  }
  return mix.startRendering();
}
