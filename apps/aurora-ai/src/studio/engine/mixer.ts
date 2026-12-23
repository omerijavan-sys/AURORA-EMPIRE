/**
 * The mixer: one channel a track (input gain, compressor, 3-band EQ, pan, fader, mute) feeding the master, with sends to
 * a shared reverb and a shared delay. Works on a live AudioContext and on an OfflineAudioContext (export), so what you
 * hear is what you export. Every control changes the sound at once (setTargetAtTime).
 */
import type { Track } from "../types";

const RAMP = 0.015;

/** A generated room impulse (decaying stereo noise), so the reverb needs no file. */
function impulse(ctx: BaseAudioContext, seconds = 2.4, decay = 3): AudioBuffer {
  const rate = ctx.sampleRate, len = Math.floor(rate * seconds);
  const buf = ctx.createBuffer(2, len, rate);
  let seed = 12345;
  const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff * 2 - 1; };
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    for (let i = 0; i < len; i++) d[i] = rnd() * Math.pow(1 - i / len, decay);
  }
  return buf;
}

export class Channel {
  readonly input: GainNode;
  readonly comp: DynamicsCompressorNode;
  readonly low: BiquadFilterNode; readonly mid: BiquadFilterNode; readonly high: BiquadFilterNode;
  readonly pan: StereoPannerNode;
  readonly fader: GainNode;
  readonly mute: GainNode;
  readonly reverbSend: GainNode; readonly delaySend: GainNode;
  readonly meter: AnalyserNode;
  constructor(private ctx: BaseAudioContext, out: AudioNode, reverb: AudioNode, delay: AudioNode) {
    this.input = ctx.createGain();
    this.comp = ctx.createDynamicsCompressor();
    this.low = ctx.createBiquadFilter(); this.low.type = "lowshelf"; this.low.frequency.value = 220;
    this.mid = ctx.createBiquadFilter(); this.mid.type = "peaking"; this.mid.frequency.value = 1200; this.mid.Q.value = 0.8;
    this.high = ctx.createBiquadFilter(); this.high.type = "highshelf"; this.high.frequency.value = 5000;
    this.pan = ctx.createStereoPanner();
    this.fader = ctx.createGain();
    this.mute = ctx.createGain();
    this.reverbSend = ctx.createGain(); this.delaySend = ctx.createGain();
    this.meter = ctx.createAnalyser(); this.meter.fftSize = 512;
    this.input.connect(this.comp).connect(this.low).connect(this.mid).connect(this.high).connect(this.pan).connect(this.fader).connect(this.mute);
    this.mute.connect(out); this.mute.connect(this.meter);
    // sends are after the fader (post-fader), so muting or pulling the fader down also silences the echo and room
    this.mute.connect(this.reverbSend).connect(reverb);
    this.mute.connect(this.delaySend).connect(delay);
  }
  set(t: Track, muted: boolean, now = false) {
    const at = this.ctx.currentTime;
    const p = (param: AudioParam, v: number) => { if (now) param.value = v; else param.setTargetAtTime(v, at, RAMP); };
    p(this.input.gain, t.gain);
    // compressor amount 0 = off (ratio 1), 1 = heavy (threshold -40 dB, ratio 12); the compressor adds its own make-up gain
    p(this.comp.threshold, -40 * t.comp); p(this.comp.ratio, 1 + 11 * t.comp); p(this.comp.knee, 6);
    p(this.comp.attack, 0.005); p(this.comp.release, 0.2);
    p(this.low.gain, t.eq.low); p(this.mid.gain, t.eq.mid); p(this.high.gain, t.eq.high);
    p(this.pan.pan, t.pan);
    p(this.fader.gain, t.volume);
    p(this.mute.gain, muted ? 0 : 1);
    p(this.reverbSend.gain, t.reverb); p(this.delaySend.gain, t.delay * 0.8);
  }
  disconnect() { for (const n of [this.input, this.comp, this.low, this.mid, this.high, this.pan, this.fader, this.mute, this.reverbSend, this.delaySend]) n.disconnect(); }
}

export class Mixer {
  readonly master: GainNode;
  readonly limiter: DynamicsCompressorNode;
  readonly meter: AnalyserNode;
  readonly metronome: GainNode;
  private reverbIn: GainNode; private delayIn: DelayNode;
  private channels = new Map<string, Channel>();
  constructor(readonly ctx: BaseAudioContext, bpm: number) {
    this.master = ctx.createGain();
    this.limiter = ctx.createDynamicsCompressor();
    this.limiter.threshold.value = -1; this.limiter.ratio.value = 20; this.limiter.attack.value = 0.002; this.limiter.release.value = 0.1; this.limiter.knee.value = 0;
    this.meter = ctx.createAnalyser(); this.meter.fftSize = 1024;
    this.master.connect(this.limiter).connect(ctx.destination);
    this.limiter.connect(this.meter);
    // reverb bus
    this.reverbIn = ctx.createGain();
    const conv = ctx.createConvolver(); conv.buffer = impulse(ctx);
    const rvOut = ctx.createGain(); rvOut.gain.value = 0.7;
    this.reverbIn.connect(conv).connect(rvOut).connect(this.master);
    // delay bus: a dotted-eighth echo with feedback and a darkening filter
    this.delayIn = ctx.createDelay(4);
    const fb = ctx.createGain(); fb.gain.value = 0.38;
    const tone = ctx.createBiquadFilter(); tone.type = "lowpass"; tone.frequency.value = 3500;
    this.delayIn.connect(tone).connect(fb).connect(this.delayIn);
    tone.connect(this.master);
    this.setTempo(bpm);
    // the click goes straight to the speakers and is never exported
    this.metronome = ctx.createGain(); this.metronome.gain.value = 0.5; this.metronome.connect(ctx.destination);
  }
  setTempo(bpm: number) { this.delayIn.delayTime.setTargetAtTime(Math.min(3.9, (60 / bpm) * 0.75), this.ctx.currentTime, 0.05); }
  /** Brings the channels in line with the tracks: new ones made, removed ones dropped, every setting applied. */
  sync(tracks: Track[], masterVolume: number, now = false) {
    const anySolo = tracks.some((t) => t.solo);
    for (const t of tracks) {
      let ch = this.channels.get(t.id);
      if (!ch) { ch = new Channel(this.ctx, this.master, this.reverbIn, this.delayIn); this.channels.set(t.id, ch); now = true; }
      ch.set(t, t.mute || (anySolo && !t.solo), now);
    }
    for (const [id, ch] of this.channels) if (!tracks.some((t) => t.id === id)) { ch.disconnect(); this.channels.delete(id); }
    if (now) this.master.gain.value = masterVolume; else this.master.gain.setTargetAtTime(masterVolume, this.ctx.currentTime, RAMP);
  }
  channel(id: string) { return this.channels.get(id); }
}

/** Peak level of an analyser now, 0 to 1. */
export function level(a: AnalyserNode, buf: Float32Array<ArrayBuffer>): number {
  a.getFloatTimeDomainData(buf);
  let m = 0;
  for (let i = 0; i < buf.length; i++) { const v = Math.abs(buf[i]); if (v > m) m = v; }
  return Math.min(1, m);
}
