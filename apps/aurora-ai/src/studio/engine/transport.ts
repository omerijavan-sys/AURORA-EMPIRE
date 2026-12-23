/**
 * Play, stop and seek: a look-ahead scheduler (every 25 ms it puts the next 120 ms of the song on the audio clock), so
 * every track plays in sync. Handles the loop region, tempo changes while playing, the metronome, and a "pattern" mode
 * that loops the drum pads' own pattern for the step sequencer.
 */
import type { Doc } from "../types";
import { beatsPerBar, clickStep } from "../theory";
import { click } from "./sounds";
import type { Mixer } from "./mixer";
import type { Buffers } from "./buffers";
import { scheduleRange } from "./schedule";

const LOOKAHEAD = 0.12;
const TICK_MS = 25;

export interface Song { doc: Doc; bpm: number; timeSig: string }

export class Transport {
  playing = false;
  private anchors: { time: number; beat: number }[] = [];
  private scheduledTo = 0;
  private timer: number | null = null;
  private sources = new Set<AudioScheduledSourceNode>();
  private buses = new Map<string, GainNode>();
  private stopBeat = 0;
  private bpm = 120;
  private pattern: (() => Doc) | null = null;
  private subs = new Set<() => void>();
  /** called when playback stops by itself (end of the song) */
  onEnded: (() => void) | null = null;
  /** keep playing past the end of the song (while recording) */
  open = false;

  constructor(private ctx: AudioContext, private mixer: Mixer, private buffers: Buffers, private song: () => Song) {}
  subscribe(f: () => void) { this.subs.add(f); return () => { this.subs.delete(f); }; }
  private emit() { this.subs.forEach((f) => f()); }

  /** Where the playhead is now, in beats. */
  position(): number {
    if (!this.playing) return this.stopBeat;
    const now = this.ctx.currentTime;
    let a = this.anchors[0];
    for (const x of this.anchors) if (x.time <= now) a = x;
    return Math.max(0, a.beat + ((now - a.time) * this.bpm) / 60);
  }
  get patternMode() { return !!this.pattern; }

  private beatAt(time: number) { const a = this.anchors[this.anchors.length - 1]; return a.beat + ((time - a.time) * this.bpm) / 60; }
  private timeAt(beat: number) { const a = this.anchors[this.anchors.length - 1]; return a.time + ((beat - a.beat) * 60) / this.bpm; }

  private bus(trackId: string): AudioNode | null {
    const ch = this.mixer.channel(trackId);
    if (!ch) return null;
    let b = this.buses.get(trackId);
    if (!b) { b = this.ctx.createGain(); b.connect(ch.input); this.buses.set(trackId, b); }
    return b;
  }

  async play(from = this.stopBeat, pattern: (() => Doc) | null = null) {
    if (this.playing) this.halt();
    if (this.ctx.state !== "running") await this.ctx.resume();
    this.pattern = pattern;
    const s = this.song();
    this.bpm = s.bpm;
    this.mixer.setTempo(s.bpm);
    const t0 = this.ctx.currentTime + 0.06;
    this.anchors = [{ time: t0, beat: from }];
    this.scheduledTo = from;
    this.playing = true;
    this.schedule(from);
    this.timer = window.setInterval(() => this.schedule(), TICK_MS);
    this.emit();
  }

  /** Stops where it is (the playhead stays there). */
  pause() { const b = this.position(); this.halt(); this.stopBeat = b; this.emit(); }
  /** Stops and goes back to where it started (or to 0 when already stopped). */
  stop(to = 0) { this.halt(); this.stopBeat = to; this.emit(); }
  seek(beat: number) {
    const b = Math.max(0, beat);
    if (this.playing) { void this.play(b, this.pattern); } else { this.stopBeat = b; this.emit(); }
  }
  /** Tempo changed: keep the playhead where it is and carry on at the new speed. */
  retempo(bpm: number) {
    this.mixer.setTempo(bpm);
    if (!this.playing) { this.bpm = bpm; return; }
    void this.play(this.position(), this.pattern);
  }

  private halt() {
    if (this.timer !== null) window.clearInterval(this.timer);
    this.timer = null;
    this.playing = false;
    const now = this.ctx.currentTime;
    for (const s of this.sources) { try { s.stop(now + 0.01); } catch { /* already stopped */ } }
    this.sources.clear();
    // the notes already started are silenced quickly, then their bus is dropped
    for (const b of this.buses.values()) { b.gain.setTargetAtTime(0, now, 0.015); const old = b; setTimeout(() => old.disconnect(), 200); }
    this.buses.clear();
  }

  private schedule(cycle?: number) {
    if (!this.playing) return;
    const s = this.song();
    if (s.bpm !== this.bpm) { this.retempo(s.bpm); return; }
    const doc = this.pattern ? this.pattern() : s.doc;
    const horizon = this.ctx.currentTime + LOOKAHEAD;
    const target = { ctx: this.ctx, mixer: this.mixer, buffers: this.buffers, bpm: this.bpm, timeOf: (b: number) => this.timeAt(b),
      out: (id: string) => this.bus(id), started: (src: AudioScheduledSourceNode) => { this.sources.add(src); src.addEventListener("ended", () => this.sources.delete(src)); } };
    let b = this.scheduledTo;
    let to = this.beatAt(horizon);
    let guard = 0;
    while (b < to && guard++ < 64) {
      const loop = doc.loop;
      if (loop.on && b < loop.end - 1e-9 && to >= loop.end - 1e-9 && loop.end > loop.start) {
        this.emitRange(target, doc, s, b, loop.end, cycle);
        // jump back: the loop start plays at the moment the loop end would have
        const t = this.timeAt(loop.end);
        this.anchors.push({ time: t, beat: loop.start });
        if (this.anchors.length > 8) this.anchors.splice(0, this.anchors.length - 8);
        b = loop.start; cycle = loop.start; to = this.beatAt(horizon);
        continue;
      }
      this.emitRange(target, doc, s, b, to, cycle);
      cycle = undefined;
      b = to;
    }
    this.scheduledTo = b;
    // the end of the song (not while looping, recording or previewing a pattern)
    if (!this.pattern && !this.open && !doc.loop.on && this.onEnded) {
      const end = Math.max(...doc.clips.map((c) => c.start + c.length), 0);
      if (end > 0 && this.position() > end + beatsPerBar(s.timeSig)) { this.pause(); this.onEnded(); }
    }
  }

  private emitRange(target: Parameters<typeof scheduleRange>[0], doc: Doc, s: Song, b0: number, b1: number, cycle?: number) {
    scheduleRange(target, doc, b0, b1, cycle);
    if (s.doc.metronome) {
      const step = clickStep(s.timeSig), bar = beatsPerBar(s.timeSig);
      for (let k = Math.ceil(b0 / step - 1e-9); k * step < b1 - 1e-9; k++) {
        const beat = k * step;
        const inBar = ((beat % bar) + bar) % bar;
        click(this.ctx, this.mixer.metronome, Math.max(this.ctx.currentTime, this.timeAt(beat)), inBar < 1e-6);
      }
    }
  }

  dispose() { this.halt(); this.subs.clear(); }
}
