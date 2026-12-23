/**
 * The project's sound, mixed offline with the Web Audio API. The preview plays this mix and the export encodes it, so
 * both sound the same: trims, speed (with or without keeping pitch), reverse, loop, pitch, fades, volume keyframes,
 * bass and treble, voice cleanup, ducking music under voice, mute and solo.
 */
import { keyed } from "../anim";
import type { ClipItem, MediaInfo, Project, Track } from "../types";
import { clamp, end } from "../types";

export const RATE = 48000;

// ---------------------------------------------------------------- sample work (pure)
/** Linear resampling of one channel to `outLen` samples (changes speed and pitch together). */
export function resample(x: Float32Array, outLen: number): Float32Array {
  const y = new Float32Array(Math.max(0, outLen));
  if (!x.length || outLen <= 0) return y;
  const step = x.length / outLen;
  for (let i = 0; i < outLen; i++) {
    const p = i * step, a = Math.floor(p), f = p - a;
    y[i] = (x[a] ?? 0) * (1 - f) + (x[Math.min(a + 1, x.length - 1)] ?? 0) * f;
  }
  return y;
}

/**
 * Changes length without changing pitch (WSOLA: overlapping windows, each placed where it lines up best with the last).
 * `factor` is output length / input length. All channels move together, lined up on their sum.
 */
export function stretch(ch: Float32Array[], factor: number): Float32Array[] {
  const n = ch[0]?.length ?? 0;
  const outLen = Math.max(0, Math.round(n * factor));
  if (!n || Math.abs(factor - 1) < 1e-3) return ch.map((c) => c.slice());
  const W = 2048, H = W / 2, tol = 384;
  const win = new Float32Array(W); for (let i = 0; i < W; i++) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / W);
  const mono = new Float32Array(n); for (const c of ch) for (let i = 0; i < n; i++) mono[i] += c[i] / ch.length;
  const out = ch.map(() => new Float32Array(outLen + W));
  const norm = new Float32Array(outLen + W);
  let prev = 0;
  for (let k = 0; k * H < outLen; k++) {
    const nominal = Math.round((k * H) / factor);
    let best = nominal;
    if (k > 0) {
      const target = prev + H;   // where the last window would naturally continue
      let bestScore = -Infinity;
      for (let pass = 0; pass < 2; pass++) {
        const centre = pass === 0 ? nominal : best, range = pass === 0 ? tol : 6, stepD = pass === 0 ? 6 : 1;
        for (let d = -range; d <= range; d += stepD) {
          const pos = centre + d;
          if (pos < 0 || pos + W / 2 > n || target + W / 2 > n) continue;
          let s = 0;
          for (let i = 0; i < W / 2; i += 8) s += mono[pos + i] * mono[target + i];
          if (s > bestScore) { bestScore = s; best = pos; }
        }
      }
    }
    const pos = clamp(best, 0, Math.max(0, n - 1));
    const o = k * H;
    for (let c = 0; c < ch.length; c++) { const src = ch[c], dst = out[c]; for (let i = 0; i < W && pos + i < n; i++) dst[o + i] += src[pos + i] * win[i]; }
    for (let i = 0; i < W; i++) norm[o + i] += win[i];
    prev = pos;
  }
  return out.map((c) => { const y = new Float32Array(outLen); for (let i = 0; i < outLen; i++) y[i] = norm[i] > 1e-3 ? c[i] / norm[i] : 0; return y; });
}

/** A simple noise gate after an 80 Hz high-pass: quiets the hiss between words. */
export function denoise(ch: Float32Array[], rate: number): Float32Array[] {
  return ch.map((x) => {
    const y = new Float32Array(x.length);
    // one-pole high-pass at 80 Hz
    const rc = 1 / (2 * Math.PI * 80), dt = 1 / rate, a = rc / (rc + dt);
    let px = 0, py = 0;
    for (let i = 0; i < x.length; i++) { py = a * (py + x[i] - px); px = x[i]; y[i] = py; }
    // gate on 20 ms windows: below -45 dB fades to 10%
    const win = Math.round(rate * 0.02), thr = Math.pow(10, -45 / 20);
    let g = 1;
    for (let s = 0; s < y.length; s += win) {
      let e = 0; const m = Math.min(y.length, s + win);
      for (let i = s; i < m; i++) e += y[i] * y[i];
      const rms = Math.sqrt(e / Math.max(1, m - s));
      const want = rms < thr ? 0.1 : 1;
      for (let i = s; i < m; i++) { g += (want - g) * 0.002; y[i] *= g; }
    }
    return y;
  });
}

/** The source samples one clip plays (trim, loop, reverse, speed, pitch, cleanup), at the file's own sample rate. */
export function clipSamples(c: ClipItem, buf: AudioBuffer): Float32Array[] {
  const rate = buf.sampleRate, chans = Math.min(2, buf.numberOfChannels);
  const src = Array.from({ length: chans }, (_, i) => buf.getChannelData(i));
  if (c.freeze) return src.map(() => new Float32Array(Math.round(c.dur * rate)));
  const need = Math.max(1, Math.round(c.dur * c.speed * rate));
  const startS = Math.round(c.in * rate), total = src[0].length;
  let seg: Float32Array[] = src.map((x) => {
    const y = new Float32Array(need);
    for (let i = 0; i < need; i++) {
      let p = startS + i;
      if (c.loop && total - startS > 0) p = startS + ((i % (total - startS)) + (total - startS)) % (total - startS);
      y[i] = p >= 0 && p < total ? x[p] : 0;
    }
    return y;
  });
  if (c.reverse) seg = seg.map((y) => y.reverse());
  const outLen = Math.max(1, Math.round(c.dur * rate));
  if (Math.abs(c.speed - 1) > 1e-3) seg = c.audio.keepPitch ? stretch(seg, outLen / need) : seg.map((y) => resample(y, outLen));
  if (Math.abs(c.audio.pitch) > 0.01) {
    const r = Math.pow(2, c.audio.pitch / 12);
    seg = stretch(seg.map((y) => resample(y, Math.round(y.length / r))), r);
    seg = seg.map((y) => (y.length === outLen ? y : resample(y, outLen)));
  }
  if (c.audio.denoise) seg = denoise(seg, rate);
  return seg;
}

/** The items that make sound, with their track. */
export function soundItems(p: Project, media: (id: string) => MediaInfo | undefined): { c: ClipItem; track: Track }[] {
  const solo = p.tracks.some((t) => t.solo);
  const out: { c: ClipItem; track: Track }[] = [];
  for (const track of p.tracks) {
    if (track.muted || (solo && !track.solo) || track.kind === "text" || track.kind === "sticker" || track.kind === "effect") continue;
    for (const it of track.items) {
      if (it.type !== "clip" || it.audio.volume <= 0) continue;
      const m = media(it.mediaId);
      if (!m || m.kind === "image" || m.has_audio === false) continue;
      out.push({ c: it, track });
    }
  }
  return out;
}

/** The gain over a clip, every 10 ms: volume keyframes, fades, and ducking under voice when the clip asks for it. */
export function gainCurve(c: ClipItem, voice: { start: number; end: number }[]): Float32Array {
  const step = 0.01, n = Math.max(2, Math.ceil(c.dur / step) + 1);
  const g = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const l = Math.min(c.dur, i * step), t = c.start + l;
    let v = keyed(c.keys.volume, l, c.audio.volume);
    if (c.audio.fadeIn > 0 && l < c.audio.fadeIn) v *= l / c.audio.fadeIn;
    if (c.audio.fadeOut > 0 && c.dur - l < c.audio.fadeOut) v *= Math.max(0, (c.dur - l) / c.audio.fadeOut);
    if (c.audio.duck && voice.length) {
      let d = 1;
      for (const r of voice) {
        if (t >= r.start - 0.25 && t <= r.end + 0.25) {
          const edge = t < r.start ? (r.start - t) / 0.25 : t > r.end ? (t - r.end) / 0.25 : 0;
          d = Math.min(d, 0.25 + 0.75 * clamp(edge, 0, 1));
        }
      }
      v *= d;
    }
    g[i] = clamp(v, 0, 4);
  }
  return g;
}

/**
 * Mixes the whole project (or [from, to]) into a stereo buffer at `rate`. `audio(id)` gives a media file's decoded sound
 * (null when it has none or isn't loaded yet).
 */
export async function renderMix(p: Project, media: (id: string) => MediaInfo | undefined, audio: (id: string) => AudioBuffer | null,
  o: { from?: number; to?: number; rate?: number; mono?: boolean } = {}): Promise<AudioBuffer> {
  const rate = o.rate ?? RATE;
  const total = Math.max(0.1, p.tracks.reduce((m, t) => t.items.reduce((n, i) => Math.max(n, end(i)), m), 0));
  const from = Math.max(0, o.from ?? 0), to = Math.min(total, o.to ?? total);
  const len = Math.max(1, Math.ceil((to - from) * rate));
  const ctx = new OfflineAudioContext(o.mono ? 1 : 2, len, rate);
  const voice = p.tracks.filter((t) => t.kind === "voice" && !t.muted).flatMap((t) => t.items.map((i) => ({ start: i.start, end: end(i) })));
  for (const { c } of soundItems(p, media)) {
    if (end(c) <= from || c.start >= to) continue;
    const buf = audio(c.mediaId);
    if (!buf) continue;
    const seg = clipSamples(c, buf);
    const ab = ctx.createBuffer(seg.length, seg[0].length, buf.sampleRate);
    seg.forEach((y, i) => ab.copyToChannel(y as Float32Array<ArrayBuffer>, i));
    const s = ctx.createBufferSource(); s.buffer = ab;
    const g = ctx.createGain();
    const when = c.start - from, offset = Math.max(0, -when);
    const curve = gainCurve(c, voice);
    const startAt = Math.max(0, when);
    // the curve covers the whole clip; when the mix starts inside the clip, take the part from there
    const skip = Math.floor(offset / 0.01);
    const part = curve.subarray(Math.min(skip, curve.length - 2));
    g.gain.setValueAtTime(part[0], startAt);
    g.gain.setValueCurveAtTime(part, startAt, Math.max(0.02, c.dur - offset));
    let node: AudioNode = s;
    node.connect(g); node = g;
    if (c.audio.bass) { const b = ctx.createBiquadFilter(); b.type = "lowshelf"; b.frequency.value = 200; b.gain.value = clamp(c.audio.bass, -12, 12); node.connect(b); node = b; }
    if (c.audio.treble) { const b = ctx.createBiquadFilter(); b.type = "highshelf"; b.frequency.value = 4000; b.gain.value = clamp(c.audio.treble, -12, 12); node.connect(b); node = b; }
    if (c.audio.enhance) {
      const pres = ctx.createBiquadFilter(); pres.type = "peaking"; pres.frequency.value = 3000; pres.Q.value = 0.9; pres.gain.value = 4;
      const low = ctx.createBiquadFilter(); low.type = "highpass"; low.frequency.value = 90;
      const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -24; comp.ratio.value = 4; comp.attack.value = 0.005; comp.release.value = 0.15; comp.knee.value = 6;
      const make = ctx.createGain(); make.gain.value = 1.5;
      node.connect(low); low.connect(pres); pres.connect(comp); comp.connect(make); node = make;
    }
    node.connect(ctx.destination);
    s.start(startAt, offset, Math.max(0.01, c.dur - offset));
  }
  return ctx.startRendering();
}

// ---------------------------------------------------------------- files
/** A WAV file from a buffer (16-bit). */
export function toWav(buf: AudioBuffer): Blob {
  const ch = buf.numberOfChannels, sr = buf.sampleRate, len = buf.length;
  const out = new DataView(new ArrayBuffer(44 + len * ch * 2));
  const w = (o: number, s: string) => { for (let i = 0; i < s.length; i++) out.setUint8(o + i, s.charCodeAt(i)); };
  w(0, "RIFF"); out.setUint32(4, 36 + len * ch * 2, true); w(8, "WAVE"); w(12, "fmt "); out.setUint32(16, 16, true); out.setUint16(20, 1, true);
  out.setUint16(22, ch, true); out.setUint32(24, sr, true); out.setUint32(28, sr * ch * 2, true); out.setUint16(32, ch * 2, true); out.setUint16(34, 16, true);
  w(36, "data"); out.setUint32(40, len * ch * 2, true);
  const data = Array.from({ length: ch }, (_, c) => buf.getChannelData(c));
  let o = 44;
  for (let i = 0; i < len; i++) for (let c = 0; c < ch; c++) { const v = clamp(data[c][i], -1, 1); out.setInt16(o, v < 0 ? v * 0x8000 : v * 0x7fff, true); o += 2; }
  return new Blob([out.buffer], { type: "audio/wav" });
}
/** Up to `n` peak values 0..1 for a waveform. */
export function peaksOf(buf: AudioBuffer, n = 1000): number[] {
  const len = buf.length, step = Math.max(1, Math.floor(len / n)), out: number[] = [];
  const chans = Array.from({ length: Math.min(2, buf.numberOfChannels) }, (_, i) => buf.getChannelData(i));
  for (let s = 0; s < len && out.length < n; s += step) {
    let m = 0;
    for (const c of chans) for (let i = s; i < Math.min(len, s + step); i += 4) m = Math.max(m, Math.abs(c[i]));
    out.push(Math.round(Math.min(1, m) * 1000) / 1000);
  }
  return out;
}
