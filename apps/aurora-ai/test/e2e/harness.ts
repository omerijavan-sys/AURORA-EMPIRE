/**
 * Video Studio end to end in a real browser (Chrome), without the server: the files are this folder's fixtures, kept on
 * the device as an upload would be. Builds a timeline (own video split and trimmed, a photo with a filter, a transition,
 * text, captions, music with a fade), renders preview frames with the preview's own path (the <video> element), exports
 * an MP4 and reads it back, comparing exported frames with the preview frames; then a Free export with the watermark,
 * WAV and MP3 sound, a JPG cover and SRT. Results go to window.__result for the test runner.
 */
import { probe, makeProxy, MediaStore, mb } from "@/video-studio/media";
import { Editor } from "@/video-studio/store";
import { newProject, projectDuration, type MediaInfo } from "@/video-studio/types";
import { Compositor } from "@/video-studio/render/gl";
import { renderFrame } from "@/video-studio/render/frame";
import { srcTime } from "@/video-studio/anim";
import { exportAudio, exportFrame, exportMp4, exportSrt } from "@/video-studio/export";

const log = (s: string) => { (document.getElementById("log")!).textContent += `\n${s}`; console.log(s); };
const out: Record<string, unknown> = { checks: [] as [string, boolean, unknown][] };
const check = (name: string, ok: boolean, extra: unknown = "") => { (out.checks as unknown[]).push([name, ok, extra]); log(`${ok ? "ok  " : "FAIL"} ${name} ${ok ? "" : JSON.stringify(extra)}`); };

async function file(name: string, type: string) { const r = await fetch(`./fixtures/${name}`); return new File([await r.blob()], name, { type, lastModified: 1 }); }
/** Average colour of a region (fractions of the frame) of a canvas. */
function avg(src: CanvasImageSource & { width: number; height: number }, x: number, y: number, w: number, h: number): number[] {
  const c = document.createElement("canvas"); c.width = 64; c.height = 64;
  const g = c.getContext("2d")!; g.drawImage(src, x * src.width, y * src.height, w * src.width, h * src.height, 0, 0, 64, 64);
  const d = g.getImageData(0, 0, 64, 64).data; const s = [0, 0, 0];
  for (let i = 0; i < d.length; i += 4) { s[0] += d[i]; s[1] += d[i + 1]; s[2] += d[i + 2]; }
  return s.map((v) => Math.round(v / (d.length / 4)));
}
const dist = (a: number[], b: number[]) => Math.max(...a.map((v, i) => Math.abs(v - b[i])));
const waitFor = async (f: () => boolean, ms = 8000) => { const t = Date.now(); while (!f()) { if (Date.now() - t > ms) return false; await new Promise((r) => setTimeout(r, 30)); } return true; };

async function main() {
  check("WebCodecs H.264 encoder", typeof VideoEncoder !== "undefined" && (await (await mb()).canEncodeVideo("avc", { width: 720, height: 1280 })));
  const [clip, photo, music] = await Promise.all([file("clip.mp4", "video/mp4"), file("photo.png", "image/png"), file("music.mp3", "audio/mpeg")]);
  // ---- what an upload measures first
  const pc = await probe(clip), pp = await probe(photo), pm = await probe(music);
  check("probe video", pc.kind === "video" && pc.width === 1280 && pc.height === 720 && Math.abs((pc.duration ?? 0) - 3) < 0.1 && pc.has_audio && !!pc.thumb && (pc.peaks?.length ?? 0) > 100, { ...pc, thumb: !!pc.thumb, peaks: pc.peaks?.length });
  check("probe photo", pp.kind === "image" && pp.width === 800 && pp.height === 1200 && !!pp.thumb, pp);
  check("probe music", pm.kind === "audio" && Math.abs((pm.duration ?? 0) - 5) < 0.2 && (pm.peaks?.length ?? 0) > 100, { ...pm, peaks: pm.peaks?.length });
  const small = await makeProxy(clip, pc);
  check("no editing copy for a small 720p clip", small === null);
  const big = await makeProxy(clip, { ...pc, width: 3840, height: 2160 });
  let proxySize: unknown = null;
  if (big) { const { Input, ALL_FORMATS, BlobSource } = await mb(); const v = await new Input({ source: new BlobSource(big), formats: ALL_FORMATS }).getPrimaryVideoTrack(); proxySize = [v?.displayWidth, v?.displayHeight]; }
  check("editing copy is 540p H.264", JSON.stringify(proxySize) === "[960,540]", proxySize);

  // ---- the project
  const store = new MediaStore("e2e");
  const info = (id: string, f: File, p: typeof pc): MediaInfo => ({ id, kind: p.kind, source: "upload", name: f.name, mime: f.type, bytes: f.size, parts: 1, duration: p.duration, width: p.width, height: p.height, has_audio: p.has_audio, peaks: p.peaks, proxy: false, thumb: true, status: "ready" });
  store.add(info("v", clip, pc), clip); store.add(info("p", photo, pp), photo); store.add(info("m", music, pm), music);
  const e = new Editor(newProject("9:16")); e.media = (id) => store.info(id);
  const v1 = e.addMedia(store.info("v")!);
  e.select([v1]); e.split(1.5);
  const v2 = e.s.selected[0];
  e.update(v2, (i) => { i.dur = 1.2; });                                     // trim the end of the second half
  const ph = e.addMedia(store.info("p")!);                                     // photo after it (Ken Burns by default)
  e.update(ph, (i) => { if (i.type === "clip") { i.dur = 2; i.filter = { id: "mono", amount: 1 }; i.trans = { id: "dissolve", dur: 0.6 }; } });
  e.update(ph, (i) => { void i; });
  const vt = e.s.project.tracks.find((t) => t.kind === "video")!;
  check("timeline: two halves and the photo, end to end", vt.items.length === 3 && Math.abs(Math.max(...vt.items.map((i) => i.start + i.dur)) - 4.7) < 1e-6, vt.items.map((i) => [i.start, i.dur]));
  e.seek(0.2); const tx = e.addText("HELLO", { dur: 1.5 }); e.update(tx, (i) => { i.tf.y = 0.2; });
  e.addCaptions([{ w: "Karibu", s: 0.5, e: 1 }, { w: "Aurora.", s: 1, e: 1.6 }]);
  e.seek(0); const mu = e.addMedia(store.info("m")!, { kind: "audio", at: 0 });
  e.update(mu, (i) => { if (i.type === "clip") { i.audio.fadeIn = 1; i.audio.volume = 0.6; } });
  const p = e.s.project;
  out.duration = 4.7;

  // ---- preview frames, the preview's own way (<video> element, small canvas)
  const pcv = document.createElement("canvas"); const comp = new Compositor(pcv, 360, 640);
  const times = [0.5, 1.3, 2.0, 2.65, 3.6];
  const preview: Record<number, number[][]> = {};
  for (const t of times) {
    // put each visible clip's <video> where the preview would
    for (const tr of p.tracks) for (const it of tr.items) if (it.type === "clip" && store.info(it.mediaId)?.kind === "video" && t >= it.start - 0.4 && t < it.start + it.dur + 0.4) {
      const el = store.video(it)!; await waitFor(() => el.readyState >= 1);
      el.currentTime = srcTime(it, t, 3, 30); await new Promise((r) => el.addEventListener("seeked", r, { once: true })); await waitFor(() => el.readyState >= 2);
    }
    await waitFor(() => !!store.bitmap("p"));
    const r = renderFrame(comp, p, t, { media: (id) => store.info(id), frame: (it) => store.picture(it) });
    check(`preview frame at ${t}s ready`, r.ready);
    preview[t] = [avg(pcv, 0.1, 0.4, 0.8, 0.3), avg(pcv, 0.3, 0.15, 0.4, 0.1)];
  }
  // the photo shows in mono: red, green and blue the same
  const mono = preview[3.6][0];
  check("filter shows in the preview (mono photo)", Math.max(...mono) - Math.min(...mono) < 8, mono);

  // ---- export MP4 720p, read it back
  const t0 = performance.now();
  let lastP = 0;
  const mp4 = await exportMp4(p, store, { height: 720, fps: 30, quality: "medium", watermark: false, onProgress: (x) => { lastP = x; } });
  out.exportSeconds = Math.round((performance.now() - t0) / 100) / 10;
  check("export finished", lastP === 1 && mp4.size > 50000, mp4.size);
  const { Input, ALL_FORMATS, BlobSource, CanvasSink } = await mb();
  const inp = new Input({ source: new BlobSource(mp4), formats: ALL_FORMATS });
  const vtk = await inp.getPrimaryVideoTrack(); const atk = await inp.getPrimaryAudioTrack();
  const dur = await inp.computeDuration();
  check("MP4 is H.264 720x1280", vtk?.codec === "avc" && vtk.displayWidth === 720 && vtk.displayHeight === 1280, [vtk?.codec, vtk?.displayWidth, vtk?.displayHeight]);
  check("MP4 has AAC sound", atk?.codec === "aac", atk?.codec);
  check("MP4 length matches the timeline", Math.abs(dur - projectDuration(p)) < 0.1, [dur, projectDuration(p)]);
  const sink = new CanvasSink(vtk!, { width: 360, height: 640, fit: "fill" });
  for (const t of times) {
    const c = await sink.getCanvas(t + 1 / 60);
    const ex = [avg(c!.canvas as HTMLCanvasElement, 0.1, 0.4, 0.8, 0.3), avg(c!.canvas as HTMLCanvasElement, 0.3, 0.15, 0.4, 0.1)];
    const d = Math.max(dist(ex[0], preview[t][0]), dist(ex[1], preview[t][1]));
    check(`export frame at ${t}s matches the preview`, d < 24, { d, export: ex, preview: preview[t] });
  }
  // sound: the music fades in (quiet at the start), and the clip's tone is there
  const { AudioBufferSink } = await mb();
  const bufs: AudioBuffer[] = []; for await (const w of new AudioBufferSink(atk!).buffers(0, 5)) bufs.push(w.buffer);
  const rms = (from: number, to: number) => { let s = 0, n = 0; let t = 0; for (const b of bufs) { const d = b.getChannelData(0); for (let i = 0; i < d.length; i++) { const tt = t + i / b.sampleRate; if (tt >= from && tt < to) { s += d[i] * d[i]; n++; } } t += b.duration; } return Math.sqrt(s / Math.max(1, n)); };
  out.rms = [rms(0, 0.05), rms(2.0, 2.3), rms(4.0, 4.6)];
  check("sound is mixed and audible", rms(2.0, 2.3) > 0.05, out.rms);

  // ---- Free: watermark bottom right
  const wmOff = await exportFrame(p, store, 1.0, 720, false, "image/png"), wmOn = await exportFrame(p, store, 1.0, 720, true, "image/png");
  const [a1, a2] = await Promise.all([createImageBitmap(wmOff), createImageBitmap(wmOn)]);
  check("cover JPG/PNG at 720p", a1.width === 720 && a1.height === 1280, [a1.width, a1.height]);
  check("Free watermark shows bottom right only", dist(avg(a1, 0.55, 0.93, 0.4, 0.05), avg(a2, 0.55, 0.93, 0.4, 0.05)) > 12 && dist(avg(a1, 0.1, 0.1, 0.4, 0.3), avg(a2, 0.1, 0.1, 0.4, 0.3)) < 3);
  const free = await exportMp4(p, store, { height: 720, fps: 24, quality: "low", watermark: true, from: 0, to: 1 });
  const fi = new Input({ source: new BlobSource(free), formats: ALL_FORMATS });
  check("24 fps short export", Math.abs((await fi.computeDuration()) - 1) < 0.1 && free.size < mp4.size);
  // ---- sound only, captions
  const wav = await exportAudio(p, store, "wav"); check("WAV export", wav.type === "audio/wav" && wav.size > 4.6 * 48000 * 4, wav.size);
  try { const mp3 = await exportAudio(p, store, "mp3"); check("MP3 export", mp3.size > 20000 && mp3.type === "audio/mpeg", mp3.size); } catch (err) { check("MP3 export", false, String(err)); }
  const srt = exportSrt(p);
  check("SRT", srt.includes("00:00:00,500 --> ") && srt.includes("Karibu Aurora."), srt);
  // ---- 1080p and 4K encodes where the device can
  const hd = await exportMp4(p, store, { height: 1080, fps: 30, quality: "high", watermark: false, from: 0, to: 0.5 });
  const hi = new Input({ source: new BlobSource(hd), formats: ALL_FORMATS }); const ht = await hi.getPrimaryVideoTrack();
  check("1080p export is 1080x1920", ht?.displayWidth === 1080 && ht?.displayHeight === 1920);
  out.can4k = await (await mb()).canEncodeVideo("avc", { width: 2160, height: 3840 });
  out.done = true;
}
main().catch((err) => { check("harness ran", false, String(err?.stack ?? err)); out.done = true; }).finally(() => { (window as unknown as { __result: unknown }).__result = out; });
