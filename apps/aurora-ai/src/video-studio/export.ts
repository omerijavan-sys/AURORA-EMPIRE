/**
 * Export: renders the timeline frame by frame with the same compositor and layout as the preview, mixes the sound with the
 * same mixer, and encodes MP4 (H.264 + AAC) with the device's encoder through mediabunny (WebCodecs). Also MP3 or WAV
 * sound, a JPG cover and an SRT captions file.
 *
 * Why in the browser: Aurora AI is a static site on Vercel and its server is Supabase Edge Functions, neither of which
 * can run FFmpeg or Remotion renders. WebCodecs uses the phone's or computer's hardware encoder, costs nothing to run,
 * and draws each frame with the very code the preview uses.
 */
import { activeOn, srcTime, visualOrder } from "./anim";
import { renderMix, toWav } from "./audio/mix";
import { mb, type MediaStore } from "./media";
import { Compositor } from "./render/gl";
import { renderFrame, type Picture } from "./render/frame";
import type { ClipItem, Item, Project, StickerItem } from "./types";
import { end, frameSize, projectDuration } from "./types";

export type Quality = "low" | "medium" | "high";
export interface ExportOpts { height: number; fps: 24 | 30 | 60; quality: Quality; watermark: boolean; from?: number; to?: number; onProgress?: (p: number, label: string) => void; signal?: AbortSignal }

export const bitrateFor = (height: number, fps: number, q: Quality) => {
  const base = height >= 2160 ? 35e6 : height >= 1080 ? 10e6 : 5e6;
  return Math.round(base * Math.sqrt(fps / 30) * (q === "low" ? 0.5 : q === "high" ? 1.6 : 1));
};
const aborted = (s?: AbortSignal) => { if (s?.aborted) throw new DOMException("Export cancelled", "AbortError"); };

/** Every picture a frame at t needs: clips (with the time in their file) and picture stickers. */
function needed(p: Project, t: number, media: MediaStore): { item: ClipItem | StickerItem; srcT: number }[] {
  const out: { item: ClipItem | StickerItem; srcT: number }[] = [];
  const solo = p.tracks.some((tr) => tr.solo && tr.kind !== "audio" && tr.kind !== "voice");
  for (const track of visualOrder(p)) {
    if (solo && !track.solo) continue;
    const on = activeOn(track, t);
    const items: Item[] = on.trans ? [on.trans.a, on.trans.b] : on.items;
    for (const it of items) {
      if (it.type === "clip") out.push({ item: it, srcT: srcTime(it, t, media.info(it.mediaId)?.duration ?? null, p.fps) });
      else if (it.type === "sticker" && it.mediaId) out.push({ item: it, srcT: 0 });
    }
  }
  return out;
}

/** Renders the project (or a part of it) to an MP4 file. */
export async function exportMp4(p: Project, media: MediaStore, o: ExportOpts): Promise<Blob> {
  const { Output, Mp4OutputFormat, BufferTarget, CanvasSource, AudioBufferSource, Input, ALL_FORMATS, CanvasSink, canEncodeVideo, canEncodeAudio } = await mb();
  const from = o.from ?? 0, to = Math.min(o.to ?? projectDuration(p), projectDuration(p));
  if (to - from <= 0.01) throw new Error("There's nothing on the timeline to export yet.");
  const { w, h } = frameSize(p.aspect, o.height);
  const bitrate = bitrateFor(o.height, o.fps, o.quality);
  if (typeof VideoEncoder === "undefined") throw new Error("This browser can't make video files. Try Chrome, Edge or Safari 17 or newer.");
  if (canEncodeVideo && !(await canEncodeVideo("avc", { width: w, height: h, bitrate }))) {
    throw new Error(`This device can't encode ${o.height === 2160 ? "4K" : `${o.height}p`} H.264 video. Choose a smaller size.`);
  }
  const frames = Math.max(1, Math.round((to - from) * o.fps));
  o.onProgress?.(0, "Preparing");

  // ---- plan which file times each clip needs, frame by frame
  const plan = new Map<string, { item: ClipItem; times: number[] }>();
  const stills = new Map<string, ImageBitmap>();
  for (let f = 0; f < frames; f++) {
    const t = from + f / o.fps;
    for (const n of needed(p, t, media)) {
      const id = n.item.type === "clip" ? n.item.mediaId : n.item.mediaId!;
      const info = media.info(id);
      if (!info) continue;
      if (info.kind === "image") { if (!stills.has(id)) stills.set(id, null as unknown as ImageBitmap); continue; }
      if (n.item.type !== "clip") continue;
      let e = plan.get(n.item.id);
      if (!e) plan.set(n.item.id, (e = { item: n.item, times: [] }));
      e.times.push(n.srcT);
    }
  }
  aborted(o.signal);
  // pictures
  let k = 0;
  for (const id of stills.keys()) {
    o.onProgress?.(0, `Loading pictures ${++k}/${stills.size}`);
    stills.set(id, await createImageBitmap(await media.full(id)));
  }
  // one frame reader per clip, giving its frames in the order the export asks for them
  const readers = new Map<string, AsyncIterator<{ canvas: HTMLCanvasElement | OffscreenCanvas } | null>>();
  const inputs: { dispose?: () => void }[] = [];
  k = 0;
  for (const [itemId, e] of plan) {
    o.onProgress?.(0, `Opening clips ${++k}/${plan.size}`);
    const input = new Input({ source: await media.source(e.item.mediaId), formats: ALL_FORMATS });
    inputs.push(input as unknown as { dispose?: () => void });
    const v = await input.getPrimaryVideoTrack();
    if (!v || !(await v.canDecode())) throw new Error(`A clip on the timeline (${media.info(e.item.mediaId)?.name ?? "video"}) can't be read on this device.`);
    const scale = Math.min(1, (Math.max(w, h) * 1.25) / Math.max(v.displayWidth, v.displayHeight));
    const sink = new CanvasSink(v, { width: Math.max(2, Math.round((v.displayWidth * scale) / 2) * 2), height: Math.max(2, Math.round((v.displayHeight * scale) / 2) * 2), fit: "fill", poolSize: 2 });
    readers.set(itemId, sink.canvasesAtTimestamps(e.times)[Symbol.asyncIterator]());
  }
  // ---- sound, from the original files
  o.onProgress?.(0, "Mixing sound");
  const sounds = new Map<string, AudioBuffer | null>();
  for (const t of p.tracks) for (const i of t.items) if (i.type === "clip" && !sounds.has(i.mediaId)) sounds.set(i.mediaId, await media.exportSound(i.mediaId));
  aborted(o.signal);
  const mix = await renderMix(p, (id) => media.info(id), (id) => sounds.get(id) ?? null, { from, to });

  // ---- encode
  const canvas = document.createElement("canvas");
  const comp = new Compositor(canvas, w, h);
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: "in-memory" }), target: new BufferTarget() });
  const videoSource = new CanvasSource(canvas, { codec: "avc", bitrate, keyFrameInterval: 2, latencyMode: "quality" });
  output.addVideoTrack(videoSource, { frameRate: o.fps });
  const audioBitrate = o.quality === "low" ? 128000 : 192000;
  // Some browsers (Firefox, Chrome on Linux) have no AAC encoder of their own: load the bundled one then.
  if (!(await canEncodeAudio("aac", { numberOfChannels: 2, sampleRate: 48000, bitrate: audioBitrate }))) {
    (await import("@mediabunny/aac-encoder")).registerAacEncoder();
  }
  const audioSource = new AudioBufferSource({ codec: "aac", bitrate: audioBitrate });
  output.addAudioTrack(audioSource);
  const cancel = () => { void output.cancel().catch(() => {}); };
  o.signal?.addEventListener("abort", cancel, { once: true });
  try {
    await output.start();
    await audioSource.add(mix);
    audioSource.close();
    const current = new Map<string, Picture>();
    const provider = {
      media: (id: string) => media.info(id),
      frame: (item: ClipItem | StickerItem): Picture | null => {
        const id = item.type === "clip" ? item.mediaId : item.mediaId!;
        const b = stills.get(id); if (b) return { img: b, w: b.width, h: b.height };
        return current.get(item.id) ?? null;
      },
    };
    for (let f = 0; f < frames; f++) {
      aborted(o.signal);
      const t = from + f / o.fps;
      for (const n of needed(p, t, media)) {
        if (n.item.type !== "clip") continue;
        const r = readers.get(n.item.id); if (!r) continue;
        const nx = await r.next();
        const c = nx.done ? null : nx.value;
        if (c) current.set(n.item.id, { img: c.canvas as TexImageSource, w: c.canvas.width, h: c.canvas.height });
      }
      renderFrame(comp, p, t, provider, { watermark: o.watermark });
      await videoSource.add(f / o.fps, 1 / o.fps);
      if (f % 5 === 0) o.onProgress?.(f / frames, `Rendering ${Math.round((f / frames) * 100)}%`);
    }
    videoSource.close();
    o.onProgress?.(1, "Finishing");
    await output.finalize();
    const buf = (output.target as InstanceType<typeof BufferTarget>).buffer;
    if (!buf) throw new Error("The export came out empty.");
    return new Blob([buf], { type: "video/mp4" });
  } finally {
    o.signal?.removeEventListener("abort", cancel);
    for (const r of readers.values()) await r.return?.(undefined).catch?.(() => {});
    for (const i of inputs) i.dispose?.();
    for (const b of stills.values()) b?.close?.();
    comp.destroy();
  }
}

/** The project's sound alone: WAV, or MP3 (encoded on the device). */
export async function exportAudio(p: Project, media: MediaStore, kind: "wav" | "mp3", o: { onProgress?: (p: number, l: string) => void; signal?: AbortSignal } = {}): Promise<Blob> {
  o.onProgress?.(0, "Mixing sound");
  const sounds = new Map<string, AudioBuffer | null>();
  for (const t of p.tracks) for (const i of t.items) if (i.type === "clip" && !sounds.has(i.mediaId)) sounds.set(i.mediaId, await media.exportSound(i.mediaId));
  aborted(o.signal);
  const mix = await renderMix(p, (id) => media.info(id), (id) => sounds.get(id) ?? null);
  if (kind === "wav") return toWav(mix);
  const [{ Output, Mp3OutputFormat, BufferTarget, AudioBufferSource, canEncodeAudio }, enc] = await Promise.all([mb(), import("@mediabunny/mp3-encoder")]);
  if (!(await canEncodeAudio("mp3"))) enc.registerMp3Encoder();
  o.onProgress?.(0.5, "Encoding MP3");
  const output = new Output({ format: new Mp3OutputFormat(), target: new BufferTarget() });
  const src = new AudioBufferSource({ codec: "mp3", bitrate: 192000 });
  output.addAudioTrack(src);
  await output.start(); await src.add(mix); src.close(); await output.finalize();
  const buf = (output.target as InstanceType<typeof BufferTarget>).buffer;
  if (!buf) throw new Error("The MP3 came out empty.");
  return new Blob([buf], { type: "audio/mpeg" });
}

/** One frame as a JPG (the cover), at the export size. */
export async function exportFrame(p: Project, media: MediaStore, t: number, height: number, watermark: boolean, type: "image/jpeg" | "image/png" = "image/jpeg"): Promise<Blob> {
  const { w, h } = frameSize(p.aspect, height);
  const { Input, ALL_FORMATS, CanvasSink } = await mb();
  const pics = new Map<string, Picture>();
  const opened: { dispose?: () => void }[] = [];
  for (const n of needed(p, t, media)) {
    const id = n.item.type === "clip" ? n.item.mediaId : n.item.mediaId!;
    const info = media.info(id); if (!info) continue;
    if (info.kind === "image") { const b = await createImageBitmap(await media.full(id)); pics.set(n.item.id, { img: b, w: b.width, h: b.height }); continue; }
    const input = new Input({ source: await media.source(id), formats: ALL_FORMATS }); opened.push(input as unknown as { dispose?: () => void });
    const v = await input.getPrimaryVideoTrack(); if (!v) continue;
    const c = await new CanvasSink(v).getCanvas(n.srcT);
    if (c) pics.set(n.item.id, { img: c.canvas as TexImageSource, w: c.canvas.width, h: c.canvas.height });
  }
  const canvas = document.createElement("canvas");
  const comp = new Compositor(canvas, w, h);
  try {
    renderFrame(comp, p, t, { media: (id) => media.info(id), frame: (item) => pics.get(item.id) ?? null }, { watermark });
    return await new Promise<Blob>((ok, no) => canvas.toBlob((b) => (b ? ok(b) : no(new Error("Couldn't save the picture."))), type, 0.92));
  } finally { comp.destroy(); for (const i of opened) i.dispose?.(); }
}

/** The captions as an SRT file. */
export function exportSrt(p: Project): string {
  const items = p.tracks.filter((t) => t.kind === "text" && !t.hidden).flatMap((t) => t.items)
    .filter((i) => i.type === "text" && (i.words?.length || p.tracks.find((t) => t.items.includes(i))?.name === "Captions"))
    .sort((a, b) => a.start - b.start);
  const ts = (s: number) => { const ms = Math.round(s * 1000); const hh = Math.floor(ms / 3600000), mm = Math.floor(ms / 60000) % 60, ss = Math.floor(ms / 1000) % 60; return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}:${String(ss).padStart(2, "0")},${String(ms % 1000).padStart(3, "0")}`; };
  return items.map((i, n) => `${n + 1}\n${ts(i.start)} --> ${ts(end(i))}\n${(i as { text: string }).text}\n`).join("\n");
}

/** A short clip of the timeline (one clip's range) as a 720p MP4, for AI tools that edit video. */
export async function cutClip(p: Project, media: MediaStore, item: ClipItem, maxSeconds: number, signal?: AbortSignal, onProgress?: (x: number) => void): Promise<Blob> {
  const solo: Project = { ...JSON.parse(JSON.stringify(p)), markers: [] };
  solo.tracks = solo.tracks.map((t) => ({ ...t, solo: false, muted: false, hidden: false, items: t.items.filter((i) => i.id === item.id).map((i) => ({ ...i, start: 0, trans: null, keys: {} })) }));
  const dur = Math.min(item.dur, maxSeconds);
  return exportMp4(solo, media, { height: 720, fps: 30, quality: "medium", watermark: false, from: 0, to: dur, signal, onProgress: (x) => onProgress?.(x) });
}
