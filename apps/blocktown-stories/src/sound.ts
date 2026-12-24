import type { Cut } from './engine/cinema';

const RATE = 48_000;

/** The voice with the sounds of the edit under it: ticks while a number counts, a whoosh on a whip pan. */
export async function mixSound(voice: AudioBuffer | null, cuts: readonly Cut[], duration: number): Promise<AudioBuffer> {
  const mix = new OfflineAudioContext(2, Math.ceil(duration * RATE), RATE);
  if (voice) {
    const source = new AudioBufferSourceNode(mix, { buffer: voice });
    source.connect(mix.destination);
    source.start(0);
  }
  const beep = (at: number, pitch: number, length: number, level: number, type: OscillatorType) => {
    const osc = new OscillatorNode(mix, { type, frequency: pitch });
    const gain = new GainNode(mix, { gain: 0 });
    gain.gain.setValueAtTime(level, at);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
    osc.connect(gain).connect(mix.destination);
    osc.start(at);
    osc.stop(at + length);
  };
  const noise = mix.createBuffer(1, RATE / 2, RATE);
  const data = noise.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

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
  return mix.startRendering();
}
