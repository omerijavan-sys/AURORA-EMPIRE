/**
 * Puts a stretch of the arrangement on an audio context's clock: piano-roll notes, drum steps and audio clips, each into
 * its track's mixer channel. Used by the live transport (a little at a time, just ahead of the playhead) and by the
 * WAV export (the whole song at once on an OfflineAudioContext).
 */
import type { Clip, Doc, Track } from "../types";
import { beatsToSec, clipEnd, fadeAt, hitEvents, noteEvents } from "../theory";
import { playNote, playPad } from "./sounds";
import type { Mixer } from "./mixer";
import type { Buffers } from "./buffers";

export interface Target {
  ctx: BaseAudioContext; mixer: Mixer; buffers: Buffers; bpm: number;
  /** context time of a beat on the timeline */
  timeOf: (beat: number) => number;
  /** where a track's sounds go (the channel's input, or a bus in front of it that can be silenced on stop) */
  out: (trackId: string) => AudioNode | null;
  /** audio sources started, so the transport can stop them */
  started?: (s: AudioScheduledSourceNode) => void;
}

/**
 * Schedules everything that starts in [b0, b1). When `cycle` is given, playback (re)starts there, so audio clips that
 * are already under way at that beat start part-way through.
 */
export function scheduleRange(t: Target, doc: Doc, b0: number, b1: number, cycle?: number) {
  const tracks = new Map<string, Track>(doc.tracks.map((x) => [x.id, x]));
  for (const c of doc.clips) {
    const tr = tracks.get(c.track);
    if (!tr) continue;
    const out = t.out(tr.id);
    if (!out) continue;
    if (c.kind === "notes") {
      for (const e of noteEvents(c, b0, b1)) {
        playNote(t.ctx, out, tr.instrument === "none" ? "keys" : tr.instrument, e.pitch, Math.max(t.ctx.currentTime, t.timeOf(e.beat)), beatsToSec(e.length, t.bpm), e.velocity);
      }
    } else if (c.kind === "drums") {
      for (const e of hitEvents(c, b0, b1)) playPad(t.ctx, out, e.pad, Math.max(t.ctx.currentTime, t.timeOf(e.beat)), e.velocity);
    } else scheduleAudio(t, c, out, b0, b1, cycle);
  }
}

function scheduleAudio(t: Target, c: Clip, out: AudioNode, b0: number, b1: number, cycle?: number) {
  if (!c.audio) return;
  const buf = t.buffers.get(c.audio.ref);
  if (!buf) return;
  const end = clipEnd(c);
  let from: number;
  if (cycle !== undefined && c.start < cycle - 1e-9 && end > cycle + 1e-9) from = cycle;
  else if (c.start >= b0 - 1e-9 && c.start < b1 - 1e-9) from = c.start;
  else return;
  const startAt = Math.max(t.ctx.currentTime, t.timeOf(from));
  const playFor = beatsToSec(end - from, t.bpm);
  if (playFor <= 0.001) return;
  const src = t.ctx.createBufferSource(); src.buffer = buf;
  const g = t.ctx.createGain();
  src.connect(g).connect(out);
  // fades: the level now, up to full at the end of the fade-in, down to silence across the fade-out
  const gain = c.gain;
  g.gain.setValueAtTime(gain * fadeAt(c, from), startAt);
  if (c.fadeIn > 0 && from < c.start + c.fadeIn) g.gain.linearRampToValueAtTime(gain, t.timeOf(c.start + c.fadeIn));
  if (c.fadeOut > 0) {
    const fo = Math.max(from, end - c.fadeOut);
    g.gain.setValueAtTime(gain * fadeAt(c, fo), Math.max(startAt, t.timeOf(fo)));
    g.gain.linearRampToValueAtTime(0, t.timeOf(end));
  }
  const into = beatsToSec(from - c.start, t.bpm);
  const a = c.audio;
  if (c.loop) {
    const loopLen = Math.max(0.01, buf.duration - a.offset);
    src.loop = true; src.loopStart = a.offset; src.loopEnd = buf.duration;
    src.start(startAt, a.offset + (into % loopLen));
    src.stop(startAt + playFor);
  } else {
    const offset = a.offset + into;
    if (offset >= buf.duration) return;
    src.start(startAt, offset, Math.min(playFor, buf.duration - offset));
  }
  t.started?.(src);
  src.addEventListener("ended", () => { try { g.disconnect(); } catch { /* gone */ } });
}
