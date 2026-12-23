/**
 * Sounds made in Web Audio, with no sample files: the melodic instruments for piano-roll notes and the 16 drum pads.
 * Every function schedules at `when` (context time) into `out`, so the same code plays live and renders the export.
 */
import type { Instrument } from "../types";
import { midiHz } from "../theory";

const noiseCache = new WeakMap<BaseAudioContext, AudioBuffer>();
function noise(ctx: BaseAudioContext): AudioBuffer {
  let b = noiseCache.get(ctx);
  if (!b) {
    b = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = b.getChannelData(0);
    let seed = 987654;
    for (let i = 0; i < d.length; i++) { seed = (seed * 1103515245 + 12345) & 0x7fffffff; d[i] = seed / 0x7fffffff * 2 - 1; }
    noiseCache.set(ctx, b);
  }
  return b;
}
const noiseSrc = (ctx: BaseAudioContext) => { const s = ctx.createBufferSource(); s.buffer = noise(ctx); s.loop = true; return s; };

/** An attack/decay/sustain/release envelope on a gain node; returns when the sound has ended. */
function adsr(g: AudioParam, when: number, dur: number, peak: number, a: number, d: number, s: number, r: number): number {
  g.setValueAtTime(0.0001, when);
  g.linearRampToValueAtTime(peak, when + a);
  g.setTargetAtTime(peak * s, when + a, d / 3);
  const off = when + Math.max(dur, a + 0.01);
  g.cancelScheduledValues(off);
  g.setTargetAtTime(0.0001, off, r / 4);
  return off + r;
}

/** One note of a melodic instrument. */
export function playNote(ctx: BaseAudioContext, out: AudioNode, inst: Instrument, pitch: number, when: number, dur: number, vel: number) {
  if (inst === "kit") { playPad(ctx, out, kitPad(pitch), when, vel); return; }
  if (inst === "none") return;
  const f = midiHz(pitch), v = Math.max(0.02, Math.min(1, vel));
  const amp = ctx.createGain(); amp.connect(out);
  const oscs: OscillatorNode[] = [];
  const osc = (type: OscillatorType, freq: number, detune = 0, to: AudioNode = amp) => {
    const o = ctx.createOscillator(); o.type = type; o.frequency.value = freq; o.detune.value = detune; o.connect(to); oscs.push(o); return o;
  };
  let end = when + dur + 0.5;
  switch (inst) {
    case "keys": {
      osc("triangle", f); const o2 = ctx.createGain(); o2.gain.value = 0.35; o2.connect(amp); osc("sine", f * 2, 0, o2);
      end = adsr(amp.gain, when, dur, 0.32 * v, 0.004, 0.9, 0.35, 0.35); break;
    }
    case "pluck": {
      const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.Q.value = 2; lp.connect(amp);
      osc("sawtooth", f, -6, lp); osc("sawtooth", f, 6, lp);
      lp.frequency.setValueAtTime(400 + 5000 * v, when); lp.frequency.exponentialRampToValueAtTime(300, when + 0.35);
      end = adsr(amp.gain, when, Math.min(dur, 0.6), 0.22 * v, 0.002, 0.3, 0.15, 0.2); break;
    }
    case "lead": {
      const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 2800; lp.Q.value = 1; lp.connect(amp);
      osc("square", f, -5, lp); osc("sawtooth", f, 7, lp);
      const lfo = ctx.createOscillator(); lfo.frequency.value = 5.5; const depth = ctx.createGain(); depth.gain.value = 0;
      depth.gain.setValueAtTime(0, when); depth.gain.linearRampToValueAtTime(12, when + 0.4);
      lfo.connect(depth); for (const o of oscs) depth.connect(o.detune); oscs.push(lfo);
      end = adsr(amp.gain, when, dur, 0.18 * v, 0.01, 0.2, 0.8, 0.15); break;
    }
    case "pad": {
      const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 1800; lp.connect(amp);
      for (const d of [-12, 0, 9]) osc("sawtooth", f, d, lp);
      osc("sine", f / 2, 0, lp);
      end = adsr(amp.gain, when, dur, 0.1 * v, 0.35, 0.8, 0.8, 0.9); break;
    }
    case "bass": {
      const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.Q.value = 4; lp.connect(amp);
      osc("sawtooth", f, 0, lp); osc("square", f / 2, 0, lp);
      lp.frequency.setValueAtTime(200 + 1400 * v, when); lp.frequency.exponentialRampToValueAtTime(180, when + 0.25);
      end = adsr(amp.gain, when, dur, 0.3 * v, 0.004, 0.25, 0.7, 0.08); break;
    }
    case "sub": {
      const shaper = ctx.createWaveShaper(); shaper.curve = drive(2.5); shaper.connect(amp);
      const o = osc("sine", f, 0, shaper);
      o.frequency.setValueAtTime(f * 2, when); o.frequency.exponentialRampToValueAtTime(f, when + 0.06);
      end = adsr(amp.gain, when, dur, 0.45 * v, 0.003, 1.2, 0.6, 0.12); break;
    }
    case "fx": {
      const bp = ctx.createBiquadFilter(); bp.type = "bandpass"; bp.Q.value = 6; bp.connect(amp);
      const n = noiseSrc(ctx); n.connect(bp);
      bp.frequency.setValueAtTime(f, when); bp.frequency.exponentialRampToValueAtTime(Math.min(16000, f * 8), when + Math.max(0.1, dur));
      const o = osc("sine", f, 0, amp); o.frequency.exponentialRampToValueAtTime(f * 2, when + Math.max(0.1, dur));
      n.start(when); n.stop(when + dur + 0.6);
      end = adsr(amp.gain, when, dur, 0.25 * v, 0.05, 0.5, 0.7, 0.5); break;
    }
  }
  for (const o of oscs) { o.start(when); o.stop(end + 0.05); }
  oscs[0]?.addEventListener("ended", () => amp.disconnect());
}

const driveCache = new Map<number, Float32Array<ArrayBuffer>>();
function drive(k: number): Float32Array<ArrayBuffer> {
  let c = driveCache.get(k);
  if (!c) { c = new Float32Array(1024); for (let i = 0; i < 1024; i++) { const x = i / 512 - 1; c[i] = Math.tanh(k * x) / Math.tanh(k); } driveCache.set(k, c); }
  return c;
}

// ---------------------------------------------------------------- drums
export const PAD_NAMES = ["Kick", "Snare", "Clap", "Hi-hat", "Open hat", "808", "Rim", "Snap", "Low tom", "Mid tom", "High tom", "Crash", "Ride", "Shaker", "Cowbell", "Perc"];
/** General MIDI drum notes for each pad, so a drum-kit track can also be played from the piano roll. */
export const PAD_MIDI = [36, 38, 39, 42, 46, 35, 37, 40, 41, 45, 48, 49, 51, 70, 56, 64];
export const kitPad = (pitch: number) => { const i = PAD_MIDI.indexOf(pitch); return i >= 0 ? i : ((pitch % 16) + 16) % 16; };

export function playPad(ctx: BaseAudioContext, out: AudioNode, pad: number, when: number, vel: number) {
  const v = Math.max(0.05, Math.min(1, vel));
  const amp = ctx.createGain(); amp.connect(out);
  const tone = (type: OscillatorType, f0: number, f1: number, sweep: number, len: number, level: number, to: AudioNode = amp) => {
    const o = ctx.createOscillator(); o.type = type; const g = ctx.createGain(); o.connect(g).connect(to);
    o.frequency.setValueAtTime(f0, when); o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), when + sweep);
    g.gain.setValueAtTime(level * v, when); g.gain.exponentialRampToValueAtTime(0.0001, when + len);
    o.start(when); o.stop(when + len + 0.02);
  };
  const hiss = (type: BiquadFilterType, f: number, q: number, len: number, level: number, attack = 0.001) => {
    const n = noiseSrc(ctx); const flt = ctx.createBiquadFilter(); flt.type = type; flt.frequency.value = f; flt.Q.value = q;
    const g = ctx.createGain(); n.connect(flt).connect(g).connect(amp);
    g.gain.setValueAtTime(0.0001, when); g.gain.linearRampToValueAtTime(level * v, when + attack); g.gain.exponentialRampToValueAtTime(0.0001, when + len);
    n.start(when, Math.random() * 1.5); n.stop(when + len + 0.02);
  };
  switch (pad) {
    case 0: tone("sine", 160, 45, 0.12, 0.45, 1); tone("triangle", 1200, 200, 0.01, 0.02, 0.3); break;                 // kick
    case 1: tone("triangle", 220, 160, 0.05, 0.15, 0.5); hiss("highpass", 1500, 0.7, 0.2, 0.6); break;                // snare
    case 2: for (const d of [0, 0.011, 0.022]) { const n = noiseSrc(ctx); const f = ctx.createBiquadFilter(); f.type = "bandpass"; f.frequency.value = 1300; f.Q.value = 1.2;
      const g = ctx.createGain(); n.connect(f).connect(g).connect(amp); const t = when + d;
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.7 * v, t + 0.001); g.gain.exponentialRampToValueAtTime(0.0001, t + (d === 0.022 ? 0.18 : 0.01));
      n.start(t, Math.random()); n.stop(t + 0.2); } break;                                                             // clap
    case 3: hiss("highpass", 8000, 0.8, 0.05, 0.45); break;                                                          // closed hat
    case 4: hiss("highpass", 7500, 0.8, 0.35, 0.35); break;                                                          // open hat
    case 5: { const s = ctx.createWaveShaper(); s.curve = drive(2); s.connect(amp);
      tone("sine", 110, 42, 0.08, 1.1, 0.9, s); break; }                                                              // 808
    case 6: tone("square", 1700, 1600, 0.01, 0.03, 0.25); hiss("bandpass", 2500, 2, 0.03, 0.3); break;               // rim
    case 7: hiss("bandpass", 2200, 1.5, 0.06, 0.8, 0.0005); break;                                                    // snap
    case 8: tone("sine", 110, 70, 0.2, 0.4, 0.8); break;                                                             // low tom
    case 9: tone("sine", 165, 110, 0.2, 0.35, 0.8); break;                                                           // mid tom
    case 10: tone("sine", 240, 170, 0.2, 0.3, 0.8); break;                                                           // high tom
    case 11: hiss("highpass", 4000, 0.5, 1.6, 0.4, 0.003); break;                                                    // crash
    case 12: hiss("bandpass", 9000, 1, 0.8, 0.22); tone("triangle", 2200, 2100, 0.5, 0.6, 0.06); break;              // ride
    case 13: hiss("highpass", 5000, 0.6, 0.08, 0.3, 0.02); break;                                                    // shaker
    case 14: { const bp = ctx.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = 800; bp.Q.value = 3; bp.connect(amp);
      tone("square", 540, 540, 0.01, 0.25, 0.25, bp); tone("square", 800, 800, 0.01, 0.25, 0.25, bp); break; }        // cowbell
    default: tone("sine", 600, 400, 0.05, 0.12, 0.6); hiss("bandpass", 1800, 3, 0.05, 0.25); break;                   // perc
  }
  // live only: in an export the render may run slower than the song, so the nodes are left for the render to finish
  if (typeof AudioContext !== "undefined" && ctx instanceof AudioContext) setTimeout(() => { try { amp.disconnect(); } catch { /* already gone */ } }, (when - ctx.currentTime + 2.5) * 1000);
}

/** The metronome click: higher and louder on the first beat of a bar. */
export function click(ctx: BaseAudioContext, out: AudioNode, when: number, accent: boolean) {
  const o = ctx.createOscillator(); const g = ctx.createGain();
  o.frequency.value = accent ? 1760 : 1180; o.connect(g).connect(out);
  g.gain.setValueAtTime(accent ? 0.9 : 0.55, when); g.gain.exponentialRampToValueAtTime(0.0001, when + 0.05);
  o.start(when); o.stop(when + 0.06);
}
