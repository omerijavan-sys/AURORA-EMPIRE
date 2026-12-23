/**
 * Decoded audio for the project's clips (recordings and generated songs), loaded from short signed links the server gives,
 * plus waveform peaks for drawing. Keyed by the clip's audio ref (a recording path or a generation id).
 */
type Entry = { state: "loading" | "ready" | "error"; buffer?: AudioBuffer; peaks?: Float32Array; error?: string; p?: Promise<AudioBuffer> };

export class Buffers {
  private map = new Map<string, Entry>();
  private urls = new Map<string, string>();
  private subs = new Set<() => void>();
  constructor(private ctx: BaseAudioContext) {}
  subscribe(f: () => void) { this.subs.add(f); return () => { this.subs.delete(f); }; }
  /** bumps whenever a file starts, finishes or fails loading */
  version = 0;
  private emit() { this.version++; this.subs.forEach((f) => f()); }

  setUrls(urls: Record<string, string>) { for (const [k, v] of Object.entries(urls)) this.urls.set(k, v); }
  hasUrl(ref: string) { return this.urls.has(ref); }
  get(ref: string) { return this.map.get(ref)?.buffer ?? null; }
  state(ref: string) { return this.map.get(ref)?.state ?? (this.urls.has(ref) ? "loading" : "error"); }
  peaks(ref: string) { return this.map.get(ref)?.peaks ?? null; }

  /** A buffer made on this device (a recording just made): usable at once, before its upload finishes. */
  put(ref: string, buffer: AudioBuffer) { this.map.set(ref, { state: "ready", buffer, peaks: peaksOf(buffer) }); this.emit(); }

  async load(ref: string): Promise<AudioBuffer> {
    const e = this.map.get(ref);
    if (e?.buffer) return e.buffer;
    if (e?.p) return e.p;
    const url = this.urls.get(ref);
    if (!url) { this.map.set(ref, { state: "error", error: "This audio's file wasn't found." }); this.emit(); throw new Error("missing"); }
    const p = (async () => {
      const r = await fetch(url);
      if (!r.ok) throw new Error(`download ${r.status}`);
      const data = await r.arrayBuffer();
      return await decode(this.ctx, data);
    })();
    this.map.set(ref, { state: "loading", p }); this.emit();
    try {
      const buffer = await p;
      this.map.set(ref, { state: "ready", buffer, peaks: peaksOf(buffer) }); this.emit();
      return buffer;
    } catch (err) {
      this.map.set(ref, { state: "error", error: "This audio couldn't be loaded." }); this.emit();
      throw err;
    }
  }
  loadAll(refs: string[]) { return Promise.allSettled(refs.map((r) => this.load(r))); }
}

/** decodeAudioData in both its promise and callback forms (older Safari has only the callback). */
export function decode(ctx: BaseAudioContext, data: ArrayBuffer): Promise<AudioBuffer> {
  return new Promise((ok, no) => {
    const p = ctx.decodeAudioData(data, ok, no) as Promise<AudioBuffer> | undefined;
    if (p && typeof p.then === "function") p.then(ok, no);
  });
}

/** Max level in 1,000 blocks a minute (enough for drawing at any zoom), as one array. */
export function peaksOf(b: AudioBuffer): Float32Array {
  const blocks = Math.max(1, Math.ceil((b.duration * 1000) / 60));
  const size = Math.max(1, Math.floor(b.length / blocks));
  const out = new Float32Array(blocks);
  for (let ch = 0; ch < b.numberOfChannels; ch++) {
    const d = b.getChannelData(ch);
    for (let i = 0; i < blocks; i++) {
      let m = 0; const end = Math.min(d.length, (i + 1) * size);
      for (let j = i * size; j < end; j += 4) { const v = Math.abs(d[j]); if (v > m) m = v; }
      if (m > out[i]) out[i] = m;
    }
  }
  return out;
}
