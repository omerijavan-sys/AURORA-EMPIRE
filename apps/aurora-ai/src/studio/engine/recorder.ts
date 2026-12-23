/**
 * Microphone recording: asks for the microphone (with the phone's voice processing off, so the studio's own chain shapes
 * the sound), records with MediaRecorder, and gives a live level/waveform through an analyser while it records.
 */
export class MicError extends Error { constructor(public kind: "denied" | "missing" | "unsupported" | "busy", msg: string) { super(msg); } }

export class Recorder {
  private stream: MediaStream | null = null;
  private rec: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  private source: MediaStreamAudioSourceNode | null = null;
  readonly analyser: AnalyserNode;
  mime = "";
  constructor(private ctx: AudioContext) { this.analyser = ctx.createAnalyser(); this.analyser.fftSize = 2048; }
  get active() { return this.rec?.state === "recording"; }

  /** Opens the microphone (asks permission the first time). */
  async open(): Promise<void> {
    if (this.stream) return;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      throw new MicError("unsupported", "This browser can't record audio. Try the latest Chrome, Edge, Firefox or Safari.");
    }
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 } });
    } catch (e) {
      const name = (e as DOMException)?.name;
      if (name === "NotAllowedError" || name === "SecurityError") throw new MicError("denied", "Microphone access is blocked. Allow the microphone for this site in your browser settings, then try again.");
      if (name === "NotFoundError" || name === "OverconstrainedError") throw new MicError("missing", "No microphone was found. Plug one in and try again.");
      throw new MicError("busy", "The microphone couldn't be opened. Another app may be using it.");
    }
    this.source = this.ctx.createMediaStreamSource(this.stream);
    this.source.connect(this.analyser);   // for the level meter only: the microphone is not played through the speakers
  }

  start() {
    if (!this.stream) throw new MicError("busy", "Open the microphone first.");
    const types = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus", "audio/ogg"];
    const type = types.find((t) => MediaRecorder.isTypeSupported?.(t)) ?? "";
    this.rec = new MediaRecorder(this.stream, type ? { mimeType: type, audioBitsPerSecond: 192000 } : undefined);
    this.mime = this.rec.mimeType || type || "audio/webm";
    this.chunks = [];
    this.rec.ondataavailable = (e) => { if (e.data.size) this.chunks.push(e.data); };
    this.rec.start(250);
  }

  /** Stops and gives the recording. */
  stop(): Promise<Blob> {
    const r = this.rec;
    if (!r || r.state === "inactive") return Promise.resolve(new Blob(this.chunks, { type: this.mime }));
    return new Promise((ok) => { r.onstop = () => ok(new Blob(this.chunks, { type: this.mime })); r.stop(); });
  }

  /** Lets go of the microphone (the browser's mic light goes off). */
  close() {
    try { this.rec?.state !== "inactive" && this.rec?.stop(); } catch { /* ignore */ }
    this.source?.disconnect(); this.source = null;
    this.stream?.getTracks().forEach((t) => t.stop()); this.stream = null; this.rec = null;
  }
}
