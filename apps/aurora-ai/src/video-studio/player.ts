/**
 * Plays the project in the preview: keeps the clock on the sound card, plays the mixed sound (the same mix the export
 * encodes), keeps each clip's <video> at the right time and draws every frame with the export's compositor.
 */
import { activeOn, srcTime, visualOrder } from "./anim";
import { renderMix } from "./audio/mix";
import type { MediaStore } from "./media";
import { Compositor } from "./render/gl";
import { renderFrame, type Placed } from "./render/frame";
import type { Editor } from "./store";
import type { ClipItem, Project } from "./types";
import { end, frameSize, projectDuration } from "./types";

export class Player {
  comp: Compositor | null = null;
  placed: Placed[] = [];
  private raf = 0; private dirty = true;
  private ctx: AudioContext | null = null; private node: AudioBufferSourceNode | null = null; private gain: GainNode | null = null;
  private mix: AudioBuffer | null = null; private mixFor = ""; private mixTimer = 0; private mixing = false;
  private startCtx = 0; private startT = 0; private playing = false;
  private ticks = new Set<(t: number) => void>();
  now = 0;
  watermark = false;
  volume = 1;
  private unsub: (() => void)[] = [];

  constructor(public editor: Editor, public media: MediaStore) {
    this.now = editor.s.playhead;
    this.unsub.push(editor.subscribe(() => { this.dirty = true; this.scheduleMix(); if (!this.playing && Math.abs(editor.s.playhead - this.now) > 1e-4) { this.now = editor.s.playhead; this.emitTick(); } }));
    this.unsub.push(media.onChange(() => { this.dirty = true; this.scheduleMix(); }));
  }
  attach(canvas: HTMLCanvasElement) {
    const { w, h } = frameSize(this.editor.s.project.aspect, 540);
    this.comp?.destroy();
    this.comp = new Compositor(canvas, w, h);
    this.dirty = true;
    cancelAnimationFrame(this.raf);
    const loop = () => { this.frame(); this.raf = requestAnimationFrame(loop); };
    this.raf = requestAnimationFrame(loop);
  }
  onTick(f: (t: number) => void) { this.ticks.add(f); return () => { this.ticks.delete(f); }; }
  private emitTick() { this.ticks.forEach((f) => f(this.now)); }
  isPlaying = () => this.playing;

  // ---------------------------------------------------------------- sound
  private audioCtx() { if (!this.ctx) { this.ctx = new AudioContext({ latencyHint: "interactive" }); this.gain = this.ctx.createGain(); this.gain.connect(this.ctx.destination); } return this.ctx; }
  private scheduleMix() {
    clearTimeout(this.mixTimer);
    this.mixTimer = window.setTimeout(() => void this.remix(), 450);
  }
  private async remix() {
    const p = this.editor.s.project;
    const sig = JSON.stringify([p.tracks.map((t) => [t.kind, t.muted, t.solo, t.items.map((i) => i.type === "clip" ? [i.id, i.mediaId, i.start, i.dur, i.in, i.speed, i.reverse, i.loop, i.freeze, i.audio, i.keys.volume] : [i.id, i.start, i.dur])]),
      this.media.all().map((m) => [m.id, !!this.media.sound(m.id)])]);
    if (sig === this.mixFor || this.mixing) { if (this.mixing) this.scheduleMix(); return; }
    this.mixing = true;
    try {
      const mix = await renderMix(p, (id) => this.media.info(id), (id) => this.media.sound(id), { rate: 48000 });
      this.mix = mix; this.mixFor = sig;
      if (this.playing) this.startSound(this.now);
    } catch (e) { console.warn("mix", e); } finally { this.mixing = false; }
  }
  private startSound(t: number) {
    const ctx = this.audioCtx();
    this.node?.stop(); this.node?.disconnect(); this.node = null;
    if (!this.mix || t >= this.mix.duration) return;
    const n = ctx.createBufferSource(); n.buffer = this.mix; n.connect(this.gain!);
    n.start(ctx.currentTime + 0.02, t);
    this.node = n; this.startCtx = ctx.currentTime + 0.02; this.startT = t;
  }

  // ---------------------------------------------------------------- transport
  play() {
    if (this.playing) return;
    const dur = projectDuration(this.editor.s.project);
    if (dur <= 0) return;
    if (this.now >= dur - 0.02) this.now = 0;
    const ctx = this.audioCtx(); void ctx.resume();
    this.playing = true;
    this.startSound(this.now);
    if (!this.node) { this.startCtx = ctx.currentTime; this.startT = this.now; }
    this.editor.set({ playing: true });
  }
  pause() {
    if (!this.playing) return;
    this.playing = false;
    this.node?.stop(); this.node = null;
    this.media.pauseAll();
    this.editor.set({ playing: false, playhead: this.now });
  }
  toggle() { if (this.playing) this.pause(); else this.play(); }
  seek(t: number) {
    const dur = projectDuration(this.editor.s.project);
    this.now = Math.max(0, Math.min(t, dur));
    if (this.playing) this.startSound(this.now);
    this.editor.set({ playhead: this.now });
    this.dirty = true; this.emitTick();
  }
  step(frames: number) { this.pause(); this.seek(this.now + frames / this.editor.s.project.fps); }
  setVolume(v: number) { this.volume = v; if (this.gain) this.gain.gain.value = v; }

  // ---------------------------------------------------------------- each frame
  private frame() {
    const p = this.editor.s.project;
    if (!this.comp || this.comp.lost) return;
    if (this.playing) {
      const ctx = this.audioCtx();
      this.now = this.startT + Math.max(0, ctx.currentTime - this.startCtx);
      const dur = projectDuration(p);
      if (this.now >= dur) { this.now = dur; this.pause(); }
      else this.editor.s = { ...this.editor.s, playhead: this.now };   // quietly, so edits made while playing use the playhead
      this.emitTick();
      this.dirty = true;
    }
    this.syncVideos(p);
    if (!this.dirty) return;
    const want = frameSize(p.aspect, 540);
    if (this.comp.w !== want.w || this.comp.h !== want.h) this.comp.resize(want.w, want.h);
    const r = renderFrame(this.comp, p, this.now, { media: (id) => this.media.info(id), frame: (it) => this.media.picture(it) }, { watermark: this.watermark });
    this.placed = r.placed;
    this.dirty = !r.ready;   // keep drawing until every frame is in
  }
  /** Puts each visible clip's <video> at the right time, playing along while the preview plays. */
  private syncVideos(p: Project) {
    const t = this.now, keep = new Set<string>();
    const clips: ClipItem[] = [];
    for (const track of visualOrder(p)) {
      const on = activeOn(track, t);
      if (on.trans) clips.push(on.trans.a, on.trans.b);
      for (const i of on.items) if (i.type === "clip") clips.push(i);
      // the next clip on the track, so it is loaded before it shows
      const next = track.items.filter((i) => i.type === "clip" && i.start > t && i.start - t < 2).sort((a, b) => a.start - b.start)[0] as ClipItem | undefined;
      if (next && this.media.info(next.mediaId)?.kind === "video") { keep.add(next.id); const v = this.media.video(next); if (v && v.paused && Math.abs(v.currentTime - next.in) > 0.1 && v.readyState >= 1) v.currentTime = srcTime(next, next.start, this.media.info(next.mediaId)?.duration ?? null); }
    }
    for (const c of clips) {
      const info = this.media.info(c.mediaId);
      if (info?.kind !== "video") continue;
      keep.add(c.id);
      const v = this.media.video(c);
      if (!v || v.readyState < 1) { this.dirty = true; continue; }
      const want = srcTime(c, t, info.duration, p.fps);
      const runs = this.playing && !c.reverse && !c.freeze && t >= c.start && t < end(c);
      if (runs) {
        const rate = Math.max(0.0625, Math.min(16, c.speed));
        if (v.playbackRate !== rate) v.playbackRate = rate;
        if (Math.abs(v.currentTime - want) > 0.25 && !v.seeking) v.currentTime = want;
        if (v.paused) void v.play().catch(() => {});
      } else {
        if (!v.paused) v.pause();
        if (Math.abs(v.currentTime - want) > 0.5 / p.fps && !v.seeking) { v.currentTime = want; this.dirty = true; }
      }
    }
    this.media.keepVideos(keep);
  }
  redraw() { this.dirty = true; }
  destroy() {
    cancelAnimationFrame(this.raf); clearTimeout(this.mixTimer);
    this.unsub.forEach((f) => f());
    this.node?.stop(); void this.ctx?.close();
    this.comp?.destroy(); this.comp = null;
  }
}
