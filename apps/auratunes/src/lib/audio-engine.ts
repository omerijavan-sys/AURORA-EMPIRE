import type { Genre, Track } from "./tracks";
import { clamp } from "./format";

/**
 * AuraEngine — a tiny Web Audio "demo synth" that stands in for real audio files.
 * It renders a genre-flavoured beat at each track's BPM/key, and exposes a real,
 * scrubbable timeline (position/seek/duration) so the UI behaves like a streaming player.
 * Swap `playStep` for an <audio> element / HLS source once the backend exists.
 */

interface Pattern {
  kick: string;
  snare: string;
  hat: string;
  /** bass steps (semitone offsets from root per bar: [bar even, bar odd]) */
  bass: string;
  bassNotes: [number, number];
  bassType: OscillatorType;
  bassLen: number; // in steps
}

const P: Record<Genre, Pattern> = {
  Afrobeats: {
    kick: "1..1..1...1..1..",
    snare: "....1.......1..1",
    hat: "1.1.1.1.1.1.1.11",
    bass: "1..1..1...1..1..",
    bassNotes: [0, 7],
    bassType: "triangle",
    bassLen: 2,
  },
  "Bongo Flava": {
    kick: "1.....1.1.....1.",
    snare: "....1.......1...",
    hat: "1.11.1.11.11.1.1",
    bass: "1.....1.1.....1.",
    bassNotes: [0, 5],
    bassType: "sine",
    bassLen: 3,
  },
  Trap: {
    kick: "1.....1...1.....",
    snare: "........1.......",
    hat: "1.1.1.1.11111.1.",
    bass: "1.....1...1.....",
    bassNotes: [0, -2],
    bassType: "sine",
    bassLen: 6,
  },
  Drill: {
    kick: "1.....1.....1...",
    snare: "........1.....1.",
    hat: "1.1.11.11.1.1.11",
    bass: "1.....1.....1...",
    bassNotes: [0, 3],
    bassType: "sine",
    bassLen: 5,
  },
  "R&B": {
    kick: "1.......1.1.....",
    snare: "....1.......1...",
    hat: "1.1.1.1.1.1.1.1.",
    bass: "1.......1.1.....",
    bassNotes: [0, 5],
    bassType: "sine",
    bassLen: 4,
  },
  "AI Experimental": {
    kick: "1..1....1..1.1..",
    snare: "....1..1....1...",
    hat: "11.1.11.1.11.1.1",
    bass: "1..1....1..1.1..",
    bassNotes: [0, 3],
    bassType: "sawtooth",
    bassLen: 2,
  },
};

const midiToHz = (m: number) => 440 * 2 ** ((m - 69) / 12);

export class AuraEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private bus: GainNode | null = null;
  private noise: AudioBuffer | null = null;

  private track: Track | null = null;
  private pos = 0;
  private anchor = 0; // ctx.currentTime when `pos` was anchored
  private playing = false;
  private volume = 0.8;

  private nextStep = 0;
  private nextTime = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  private raf = 0;
  private lastEmit = 0;
  private snapshot = 0;
  private listeners = new Set<() => void>();

  onEnded: (() => void) | null = null;

  /* ---------- external store (progress) ---------- */
  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };
  getSnapshot = () => this.snapshot;
  private emit(force = false) {
    const now = performance.now();
    if (!force && now - this.lastEmit < 33) return;
    this.lastEmit = now;
    this.snapshot = this.getPosition();
    this.listeners.forEach((l) => l());
  }

  /* ---------- public API ---------- */
  getPosition(): number {
    if (!this.track) return 0;
    if (!this.playing || !this.ctx) return this.pos;
    return clamp(this.pos + (this.ctx.currentTime - this.anchor), 0, this.track.duration);
  }

  load(track: Track, startAt = 0) {
    this.stopVoices();
    this.track = track;
    this.pos = clamp(startAt, 0, track.duration);
    this.playing = false;
    this.emit(true);
    this.play();
  }

  play() {
    if (!this.track || this.playing) return;
    const ctx = this.ensureContext();
    void ctx.resume();
    this.playing = true;
    this.anchor = ctx.currentTime;
    this.startVoices();
    this.loop();
  }

  pause() {
    if (!this.playing) return;
    this.pos = this.getPosition();
    this.playing = false;
    this.stopVoices();
    cancelAnimationFrame(this.raf);
    this.emit(true);
  }

  seek(seconds: number) {
    if (!this.track) return;
    const t = clamp(seconds, 0, this.track.duration);
    const resume = this.playing;
    this.stopVoices();
    this.pos = t;
    this.playing = false;
    if (resume) {
      this.playing = true;
      this.anchor = this.ctx!.currentTime;
      this.startVoices();
    }
    this.emit(true);
  }

  setVolume(v: number) {
    this.volume = clamp(v);
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.volume ** 2 * 0.9, this.ctx.currentTime, 0.02);
    }
  }

  destroy() {
    this.stopVoices();
    cancelAnimationFrame(this.raf);
    this.listeners.clear();
    void this.ctx?.close();
    this.ctx = null;
  }

  /* ---------- internals ---------- */
  private ensureContext(): AudioContext {
    if (this.ctx) return this.ctx;
    const Ctor: typeof AudioContext =
      window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctor();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 6;
    const master = ctx.createGain();
    master.gain.value = this.volume ** 2 * 0.9;
    master.connect(comp).connect(ctx.destination);

    const buf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

    this.ctx = ctx;
    this.master = master;
    this.noise = buf;
    return ctx;
  }

  private stepDur() {
    return 60 / this.track!.bpm / 4;
  }

  private startVoices() {
    const ctx = this.ctx!;
    this.bus = ctx.createGain();
    this.bus.connect(this.master!);
    const sd = this.stepDur();
    this.nextStep = Math.ceil(this.pos / sd - 1e-6);
    this.nextTime = ctx.currentTime + (this.nextStep * sd - this.pos);
    this.schedule();
    this.timer = setInterval(() => this.schedule(), 30);
  }

  private stopVoices() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    if (this.bus && this.ctx) {
      const bus = this.bus;
      bus.gain.cancelScheduledValues(this.ctx.currentTime);
      bus.gain.setTargetAtTime(0, this.ctx.currentTime, 0.015);
      setTimeout(() => bus.disconnect(), 150);
    }
    this.bus = null;
  }

  private loop = () => {
    if (!this.playing || !this.track) return;
    if (this.getPosition() >= this.track.duration - 0.02) {
      this.pos = this.track.duration;
      this.playing = false;
      this.stopVoices();
      this.emit(true);
      this.onEnded?.();
      return;
    }
    this.emit();
    this.raf = requestAnimationFrame(this.loop);
  };

  private schedule() {
    if (!this.ctx || !this.track || !this.bus) return;
    const sd = this.stepDur();
    while (this.nextTime < this.ctx.currentTime + 0.18) {
      this.playStep(this.nextStep, Math.max(this.nextTime, this.ctx.currentTime));
      this.nextStep++;
      this.nextTime += sd;
    }
  }

  private playStep(step: number, t: number) {
    const tr = this.track!;
    const p = P[tr.genre];
    const i = step % 16;
    const bar = Math.floor(step / 16);

    if (p.kick[i] === "1") this.kick(t, tr.genre === "Trap" || tr.genre === "Drill");
    if (p.snare[i] === "1") this.snare(t);
    if (p.hat[i] === "1") this.hat(t, i % 4 === 0 ? 0.5 : 0.3);
    if (p.bass[i] === "1") {
      const semis = p.bassNotes[bar % 2];
      const midi = tr.root - 12 + semis;
      this.bassNote(t, midiToHz(midi), p.bassLen * this.stepDur(), p.bassType);
    }
    // harmony: a soft pad chord per bar, arpeggio for AI tracks
    const third = tr.mode === "min" ? 3 : 4;
    const chord = [0, third, 7, 12];
    if (i === 0) {
      const root = tr.root + 12 + (bar % 4 === 3 ? 5 : bar % 4 === 2 ? 3 : 0);
      chord.forEach((c) => this.pad(t, midiToHz(root + c), this.stepDur() * 16));
    }
    if (tr.genre === "AI Experimental" || tr.genre === "Afrobeats") {
      if (i % 2 === 1 || tr.genre === "AI Experimental") {
        const n = chord[(step * 3 + bar) % 4] + 24;
        this.pluck(t, midiToHz(tr.root + n), tr.genre === "AI Experimental" ? 0.05 : 0.035);
      }
    }
  }

  /* ---------- voices ---------- */
  private env(g: GainNode, t: number, peak: number, attack: number, decay: number) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  }

  private kick(t: number, long: boolean) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.setValueAtTime(long ? 120 : 150, t);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.14);
    this.env(g, t, 0.9, 0.003, long ? 0.45 : 0.32);
    o.connect(g).connect(this.bus!);
    o.start(t);
    o.stop(t + 0.6);
  }

  private noiseVoice(t: number, dur: number, type: BiquadFilterType, freq: number, peak: number) {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    const g = ctx.createGain();
    this.env(g, t, peak, 0.002, dur);
    src.connect(f).connect(g).connect(this.bus!);
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.05);
  }

  private snare(t: number) {
    this.noiseVoice(t, 0.16, "bandpass", 1900, 0.5);
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = "triangle";
    o.frequency.setValueAtTime(220, t);
    o.frequency.exponentialRampToValueAtTime(130, t + 0.08);
    this.env(g, t, 0.25, 0.002, 0.1);
    o.connect(g).connect(this.bus!);
    o.start(t);
    o.stop(t + 0.2);
  }

  private hat(t: number, peak: number) {
    this.noiseVoice(t, 0.045, "highpass", 7500, peak * 0.45);
  }

  private bassNote(t: number, hz: number, len: number, type: OscillatorType) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    const f = ctx.createBiquadFilter();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(hz, t);
    f.type = "lowpass";
    f.frequency.value = type === "sine" ? 400 : 320;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.55, t + 0.01);
    g.gain.setTargetAtTime(0.0001, t + Math.max(0.05, len * 0.7), len * 0.15 + 0.03);
    o.connect(f).connect(g).connect(this.bus!);
    o.start(t);
    o.stop(t + len + 0.4);
  }

  private pad(t: number, hz: number, len: number) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = "triangle";
    o.frequency.value = hz;
    o.detune.value = (Math.random() - 0.5) * 12;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.045, t + len * 0.25);
    g.gain.linearRampToValueAtTime(0.0001, t + len);
    o.connect(g).connect(this.bus!);
    o.start(t);
    o.stop(t + len + 0.05);
  }

  private pluck(t: number, hz: number, peak: number) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = "sine";
    o.frequency.value = hz;
    this.env(g, t, peak, 0.004, 0.22);
    o.connect(g).connect(this.bus!);
    o.start(t);
    o.stop(t + 0.3);
  }
}
