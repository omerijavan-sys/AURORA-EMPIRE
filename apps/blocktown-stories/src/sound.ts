import type { Cut } from './engine/cinema';
import { rand } from './engine/kit';

const RATE = 48_000;

/** Decodes a voice recording without needing a tap first, unlike a playing AudioContext. */
export const decode = (bytes: ArrayBuffer) => new OfflineAudioContext(2, 1, RATE).decodeAudioData(bytes);

/**
 * Builds the whole soundtrack at once, off the clock: the voice, ticks while a
 * number counts, a whoosh on a whip pan and quiet music under it all. The same
 * story always gives the same sound.
 */
export async function mixSound(voice: AudioBuffer | null, cuts: readonly Cut[], duration: number, music: { seed: number } | null): Promise<AudioBuffer> {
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
