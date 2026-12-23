/** Everything that makes sound for one open project, made once when the editor opens and closed when it closes. */
import { Mixer } from "./mixer";
import { Buffers } from "./buffers";
import { Transport, type Song } from "./transport";
import { Recorder } from "./recorder";

export class Engine {
  readonly ctx: AudioContext;
  readonly mixer: Mixer;
  readonly buffers: Buffers;
  readonly transport: Transport;
  readonly recorder: Recorder;
  constructor(song: () => Song) {
    const AC: typeof AudioContext = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) throw new Error("This browser can't play audio from web pages. Try the latest Chrome, Edge, Firefox or Safari.");
    this.ctx = new AC({ latencyHint: "interactive" });
    const s = song();
    this.mixer = new Mixer(this.ctx, s.bpm);
    this.mixer.sync(s.doc.tracks, s.doc.master.volume, true);
    this.buffers = new Buffers(this.ctx);
    this.transport = new Transport(this.ctx, this.mixer, this.buffers, song);
    this.recorder = new Recorder(this.ctx);
  }
  /** Browsers only start audio after a tap or key press. */
  unlock() { if (this.ctx.state !== "running") void this.ctx.resume(); }
  dispose() { this.transport.dispose(); this.recorder.close(); void this.ctx.close(); }
}
