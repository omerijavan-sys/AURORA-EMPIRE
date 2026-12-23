/**
 * The project's files on this device: what the browser plays in the preview (the small editing copy when there is one),
 * decoded sound for the mix, pictures, and the full-quality files the export reads. Also measures new files before they
 * are uploaded (length, size, sound, waveform, thumbnail) and makes the small editing copy.
 */
import { links as fetchLinks, type Links } from "./api";
import { peaksOf } from "./audio/mix";
import type { ClipItem, MediaInfo, StickerItem } from "./types";
import type { Picture } from "./render/frame";

type MB = typeof import("mediabunny");
let mbP: Promise<MB> | null = null;
export const mb = () => (mbP ??= import("mediabunny"));

export interface Probe { kind: "video" | "image" | "audio"; duration: number | null; width: number | null; height: number | null; has_audio: boolean; peaks: number[] | null; thumb: Blob | null }

/** Measures a file on the device before it is uploaded. Throws when the browser can't open it (an MKV it can't play). */
export async function probe(file: Blob): Promise<Probe> {
  const type = file.type;
  if (type.startsWith("image/")) {
    const bmp = await createImageBitmap(file);
    const thumb = await toJpeg(bmp, 320);
    const out = { kind: "image" as const, duration: null, width: bmp.width, height: bmp.height, has_audio: false, peaks: null, thumb };
    bmp.close(); return out;
  }
  const { Input, ALL_FORMATS, BlobSource, CanvasSink } = await mb();
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
  const duration = await input.computeDuration().catch(() => null);
  const v = await input.getPrimaryVideoTrack().catch(() => null);
  const a = await input.getPrimaryAudioTrack().catch(() => null);
  if (!v && !a) throw new Error("This browser can't open that file.");
  let width: number | null = null, height: number | null = null, thumb: Blob | null = null;
  if (v) {
    if (!(await v.canDecode())) throw new Error("This browser can't play that video. Try MP4 or WEBM.");
    width = v.displayWidth; height = v.displayHeight;
    try {
      const sink = new CanvasSink(v, { width: 320, fit: "contain", height: Math.round((320 * height) / Math.max(1, width)) });
      const w = await sink.getCanvas(Math.min(1, (duration ?? 2) / 2));
      if (w) thumb = await toJpeg(w.canvas, 320);
    } catch { /* no thumbnail */ }
  }
  let peaks: number[] | null = null;
  if (a && (await a.canDecode().catch(() => false))) {
    try { peaks = peaksOf(await decodeTrack(a, Math.min(duration ?? 600, 1800)), 1000); } catch { peaks = null; }
  }
  return { kind: v ? "video" : "audio", duration, width, height, has_audio: !!a, peaks, thumb };
}

async function toJpeg(src: CanvasImageSource & { width: number; height: number }, w: number): Promise<Blob | null> {
  const h = Math.max(1, Math.round((w * src.height) / Math.max(1, src.width)));
  const c = typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(w, h) : Object.assign(document.createElement("canvas"), { width: w, height: h });
  (c.getContext("2d") as CanvasRenderingContext2D).drawImage(src, 0, 0, w, h);
  return "convertToBlob" in c ? (c as OffscreenCanvas).convertToBlob({ type: "image/jpeg", quality: 0.8 }) : new Promise((r) => (c as HTMLCanvasElement).toBlob(r, "image/jpeg", 0.8));
}

/** A track's sound as one AudioBuffer (up to `maxSeconds`). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function decodeTrack(track: any, maxSeconds = 3600): Promise<AudioBuffer> {
  const { AudioBufferSink } = await mb();
  const sink = new AudioBufferSink(track);
  const chunks: { buffer: AudioBuffer; timestamp: number }[] = [];
  for await (const w of sink.buffers(0, maxSeconds)) chunks.push({ buffer: w.buffer, timestamp: w.timestamp });
  if (!chunks.length) throw new Error("no sound");
  const rate = chunks[0].buffer.sampleRate, ch = Math.min(2, chunks[0].buffer.numberOfChannels);
  const endS = chunks.reduce((m, c) => Math.max(m, Math.round(Math.max(0, c.timestamp) * rate) + c.buffer.length), 0);
  const out = new AudioBuffer({ numberOfChannels: ch, length: Math.max(1, endS), sampleRate: rate });
  for (const c of chunks) {
    const at = Math.round(Math.max(0, c.timestamp) * rate);
    for (let i = 0; i < ch; i++) out.copyToChannel(c.buffer.getChannelData(Math.min(i, c.buffer.numberOfChannels - 1)) as Float32Array<ArrayBuffer>, i, at);
  }
  return out;
}

/** A 540p H.264 copy for smooth editing of big or 4K videos (null when it isn't worth it or the device can't). */
export async function makeProxy(file: Blob, p: Probe, onProgress?: (x: number) => void): Promise<Blob | null> {
  if (p.kind !== "video" || !p.width || !p.height) return null;
  if (file.size < 25 * 1048576 && Math.min(p.width, p.height) <= 1080) return null;
  if (typeof VideoEncoder === "undefined") return null;
  try {
    const { Input, Output, Conversion, ALL_FORMATS, BlobSource, BufferTarget, Mp4OutputFormat, QUALITY_LOW } = await mb();
    const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
    const output = new Output({ format: new Mp4OutputFormat({ fastStart: "in-memory" }), target: new BufferTarget() });
    const landscape = p.width >= p.height;
    const conv = await Conversion.init({ input, output, video: { ...(landscape ? { height: 540 } : { width: 540 }), codec: "avc", quality: QUALITY_LOW }, audio: { codec: "aac", bitrate: 96000 } });
    if (!conv.isValid) return null;
    if (onProgress) conv.onProgress = onProgress;
    await conv.execute();
    const buf = (output.target as InstanceType<typeof BufferTarget>).buffer;
    return buf && buf.byteLength ? new Blob([buf], { type: "video/mp4" }) : null;
  } catch { return null; }
}

// ---------------------------------------------------------------- the project's files
interface Entry {
  info: MediaInfo; local?: Blob; links?: Links; linksAt?: number;
  full?: Promise<Blob>; play?: Promise<string>; image?: Promise<ImageBitmap>; audio?: Promise<AudioBuffer | null>;
  bitmap?: ImageBitmap; sound?: AudioBuffer | null; playUrl?: string;
}

export class MediaStore {
  private m = new Map<string, Entry>();
  private videos = new Map<string, HTMLVideoElement>();
  private listeners = new Set<() => void>();
  constructor(public project: string) {}
  onChange(f: () => void) { this.listeners.add(f); return () => { this.listeners.delete(f); }; }
  private changed() { this.listeners.forEach((f) => f()); }

  set(list: MediaInfo[]) { for (const i of list) this.add(i); }
  add(info: MediaInfo, local?: Blob) {
    const e = this.m.get(info.id);
    if (e) { e.info = { ...e.info, ...info }; if (local) e.local = local; }
    else this.m.set(info.id, { info, local });
    this.changed();
  }
  remove(id: string) {
    const e = this.m.get(id);
    if (e?.playUrl?.startsWith("blob:")) URL.revokeObjectURL(e.playUrl);
    e?.bitmap?.close();
    this.m.delete(id); this.changed();
  }
  info = (id: string) => this.m.get(id)?.info;
  all = () => [...this.m.values()].map((e) => e.info);

  private async linksFor(id: string): Promise<Links | null> {
    const e = this.m.get(id); if (!e) return null;
    if (e.links && e.linksAt && Date.now() - e.linksAt < 5 * 3600000) return e.links;
    const r = await fetchLinks(this.project, [id]);
    e.links = r.urls[id]; e.linksAt = Date.now();
    return e.links ?? null;
  }
  async thumbUrl(id: string): Promise<string | null> {
    const e = this.m.get(id); if (!e?.info.thumb) return null;
    return (await this.linksFor(id))?.thumb ?? null;
  }
  /** The whole original file (downloaded once; numbered parts joined). */
  full(id: string, onProgress?: (got: number, total: number) => void): Promise<Blob> {
    const e = this.m.get(id); if (!e) return Promise.reject(new Error("missing file"));
    if (e.local) return Promise.resolve(e.local);
    return (e.full ??= (async () => {
      const l = await this.linksFor(id);
      if (!l?.parts.length) throw new Error("This file can't be reached right now.");
      const blobs: Blob[] = []; let got = 0;
      for (const u of l.parts) {
        const r = await fetch(u); if (!r.ok || !r.body) throw new Error(`Download failed (${r.status})`);
        const reader = r.body.getReader(); const chunks: Uint8Array[] = [];
        for (;;) { const { done, value } = await reader.read(); if (done) break; chunks.push(value); got += value.length; onProgress?.(got, e.info.bytes); }
        blobs.push(new Blob(chunks as BlobPart[]));
      }
      return new Blob(blobs, { type: e.info.mime });
    })().catch((err) => { e.full = undefined; throw err; }));
  }
  /** A source mediabunny can read for the export: the file on the device, or a link it reads in ranges. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  async source(id: string): Promise<any> {
    const { BlobSource, UrlSource } = await mb();
    const e = this.m.get(id)!;
    if (e.local) return new BlobSource(e.local);
    if (e.info.parts === 1) { const l = await this.linksFor(id); if (l?.parts[0]) return new UrlSource(l.parts[0]); }
    return new BlobSource(await this.full(id));
  }
  /** What the preview plays: the file on the device, else the editing copy, else the original. */
  playUrl(id: string): Promise<string> {
    const e = this.m.get(id); if (!e) return Promise.reject(new Error("missing file"));
    return (e.play ??= (async () => {
      if (e.local) return (e.playUrl = URL.createObjectURL(e.local));
      const l = await this.linksFor(id);
      if (l?.proxy) return (e.playUrl = l.proxy);
      if (e.info.parts === 1 && l?.parts[0]) return (e.playUrl = l.parts[0]);
      return (e.playUrl = URL.createObjectURL(await this.full(id)));
    })().catch((err) => { e.play = undefined; throw err; }));
  }
  /** A picture file as a bitmap (loaded once). */
  bitmap(id: string): ImageBitmap | null {
    const e = this.m.get(id); if (!e) return null;
    if (e.bitmap) return e.bitmap;
    e.image ??= (async () => {
      const blob = e.local ?? await this.full(id);
      const b = await createImageBitmap(blob);
      e.bitmap = b; this.changed(); return b;
    })().catch((err) => { e.image = undefined; throw err; });
    return null;
  }
  /** Decoded sound of a file (null when it has none). Starts loading the first time and tells listeners when ready. */
  sound(id: string): AudioBuffer | null {
    const e = this.m.get(id); if (!e) return null;
    if (e.sound !== undefined) return e.sound;
    e.audio ??= (async () => {
      if (e.info.kind === "image" || e.info.has_audio === false) return null;
      const { Input, ALL_FORMATS, BlobSource, UrlSource } = await mb();
      const l = e.local ? null : await this.linksFor(id);
      const src = e.local ? new BlobSource(e.local) : l?.proxy ? new UrlSource(l.proxy) : e.info.parts === 1 && l?.parts[0] ? new UrlSource(l.parts[0]) : new BlobSource(await this.full(id));
      const input = new Input({ source: src, formats: ALL_FORMATS });
      const a = await input.getPrimaryAudioTrack();
      if (!a || !(await a.canDecode())) return null;
      return decodeTrack(a);
    })().then((b) => { e.sound = b; this.changed(); return b; }, () => { e.sound = null; this.changed(); return null; });
    return null;
  }
  /** Decoded sound of a file, waiting for it to load. */
  async soundAsync(id: string): Promise<AudioBuffer | null> {
    const e = this.m.get(id); if (!e) return null;
    if (e.sound !== undefined) return e.sound;
    this.sound(id);
    return (await e.audio) ?? null;
  }
  /** Full-quality sound for the export (from the original, not the editing copy). */
  async exportSound(id: string): Promise<AudioBuffer | null> {
    const e = this.m.get(id); if (!e || e.info.kind === "image" || e.info.has_audio === false) return null;
    if (e.local || !e.info.proxy) return this.soundAsync(id);
    const { Input, ALL_FORMATS } = await mb();
    const input = new Input({ source: await this.source(id), formats: ALL_FORMATS });
    const a = await input.getPrimaryAudioTrack();
    return a && (await a.canDecode()) ? decodeTrack(a) : null;
  }

  // ---------------------------------------------------------------- preview frames
  /** A muted <video> for a clip in the preview, loading its file. */
  video(item: ClipItem): HTMLVideoElement | null {
    let v = this.videos.get(item.id);
    if (v && v.dataset.media !== item.mediaId) { v.removeAttribute("src"); v.load(); this.videos.delete(item.id); v = undefined; }
    if (!v) {
      v = document.createElement("video");
      v.muted = true; v.playsInline = true; v.preload = "auto"; v.crossOrigin = "anonymous";
      v.dataset.media = item.mediaId;
      v.addEventListener("seeked", () => this.changed());
      v.addEventListener("loadeddata", () => this.changed());
      this.videos.set(item.id, v);
      const el = v;
      void this.playUrl(item.mediaId).then((u) => { el.src = u; }).catch(() => {});
    }
    return v;
  }
  videoFor = (id: string) => this.videos.get(id);
  /** Keeps only the <video>s of these clips (others are let go). */
  keepVideos(ids: Set<string>) {
    for (const [id, v] of this.videos) if (!ids.has(id)) { v.pause(); v.removeAttribute("src"); v.load(); this.videos.delete(id); }
  }
  pauseAll() { for (const v of this.videos.values()) v.pause(); }

  /** The preview's FrameProvider picture for a clip or picture sticker. */
  picture(item: ClipItem | StickerItem): Picture | null {
    const id = (item as ClipItem).mediaId ?? (item as StickerItem).mediaId;
    if (!id) return null;
    const info = this.info(id); if (!info) return null;
    if (info.kind === "image") { const b = this.bitmap(id); return b ? { img: b, w: b.width, h: b.height } : null; }
    if (info.kind !== "video" || item.type !== "clip") return null;
    const v = this.video(item);
    if (!v || v.readyState < 2 || !v.videoWidth) return null;
    return { img: v, w: v.videoWidth, h: v.videoHeight };
  }
  destroy() {
    this.keepVideos(new Set());
    for (const e of this.m.values()) { if (e.playUrl?.startsWith("blob:")) URL.revokeObjectURL(e.playUrl); e.bitmap?.close(); }
    this.m.clear(); this.listeners.clear();
  }
}
