/// <reference lib="webworker" />
// Local Whisper engine. Runs off the main thread so recording and playback stay smooth.
// Weights download once from the Hugging Face Hub and are kept in Cache Storage (env.useBrowserCache), as are the
// ONNX Runtime WASM binaries (env.useWasmCache), which transformers.js loads from jsDelivr rather than this site.
import type { AutomaticSpeechRecognitionOutput, AutomaticSpeechRecognitionPipeline } from "@huggingface/transformers";
import { chunksToSegments, type RawChunk } from "../transcript.ts";
import { TRANSFORMERS_URL, WHISPER_MODEL_ID, type Device, type WhisperEvent, type WhisperRequest } from "./protocol.ts";

declare const self: DedicatedWorkerGlobalScope;

// transformers.js is loaded from jsDelivr at run time (the same CDN it already uses for ONNX Runtime's WASM) instead
// of being bundled: it keeps the site small and keeps a 450 KB minified third-party file out of the repository's
// committed /echovault build. The service worker caches it for offline use. Types still come from the npm package.
type Transformers = typeof import("@huggingface/transformers");
let lib: Transformers | null = null;
async function transformers(): Promise<Transformers> {
  if (lib) return lib;
  const t = (await import(/* webpackIgnore: true */ TRANSFORMERS_URL)) as Transformers;
  t.env.allowLocalModels = false;
  t.env.useBrowserCache = true;
  t.env.useWasmCache = true;
  return (lib = t);
}

const SR = 16_000;
const post = (e: WhisperEvent) => self.postMessage(e);

let loading: Promise<void> | null = null;
let asr: AutomaticSpeechRecognitionPipeline | null = null;
let device: Device = "wasm";
const cancelled = new Set<string>();

async function webgpuAvailable(): Promise<{ f16: boolean } | null> {
  const gpu = (self.navigator as Navigator & { gpu?: { requestAdapter(): Promise<{ features: Set<string> } | null> } }).gpu;
  if (!gpu) return null;
  try {
    const adapter = await gpu.requestAdapter();
    return adapter ? { f16: adapter.features.has("shader-f16") } : null;
  } catch {
    return null;
  }
}

function progressTracker() {
  const files = new Map<string, { loaded: number; total: number }>();
  return (p: { status: string; file?: string; loaded?: number; total?: number }) => {
    if (p.status !== "progress" || !p.file || !p.total) return;
    files.set(p.file, { loaded: p.loaded ?? 0, total: p.total });
    let loaded = 0;
    let total = 0;
    for (const f of files.values()) {
      loaded += f.loaded;
      total += f.total;
    }
    post({ type: "download", loaded, total, file: p.file });
  };
}

// The encoder is sensitive to quantisation, so it stays fp32 (fp16 on GPUs that support it); the decoder is
// quantised, which is where most of the speed and size savings are.
const WEBGPU_DTYPE = (f16: boolean) => ({ encoder_model: f16 ? "fp16" : "fp32", decoder_model_merged: "q4" }) as const;
const WASM_DTYPE = { encoder_model: "fp32", decoder_model_merged: "q8" } as const;

async function loadWith(target: Device, dtype: Record<string, string>) {
  const { pipeline } = await transformers();
  asr?.dispose?.();
  asr = (await pipeline("automatic-speech-recognition", WHISPER_MODEL_ID, {
    device: target,
    dtype: dtype as never,
    progress_callback: progressTracker(),
  })) as AutomaticSpeechRecognitionPipeline;
  device = target;
}

async function load() {
  const gpu = await webgpuAvailable();
  if (gpu) {
    try {
      const dtype = WEBGPU_DTYPE(gpu.f16);
      await loadWith("webgpu", dtype);
      post({ type: "ready", device: "webgpu", dtype: `${dtype.encoder_model}/${dtype.decoder_model_merged}`, fellBack: false });
      return;
    } catch {
      asr = null;
    }
  }
  await loadWith("wasm", WASM_DTYPE);
  post({ type: "ready", device: "wasm", dtype: "fp32/q8", fellBack: Boolean(gpu) });
}

async function runWindow(audio: Float32Array, onText: (t: string) => void): Promise<RawChunk[]> {
  const { WhisperTextStreamer } = await transformers();
  let text = "";
  const streamer = new WhisperTextStreamer(asr!.tokenizer as never, {
    skip_prompt: true,
    callback_function: (t: string) => {
      text += t;
      onText(text);
    },
  });
  const out = (await asr!(audio, { return_timestamps: true, chunk_length_s: 30, stride_length_s: 0, streamer } as never)) as AutomaticSpeechRecognitionOutput;
  if (out.chunks?.length) return out.chunks as RawChunk[];
  return out.text.trim() ? [{ timestamp: [0, null], text: out.text }] : [];
}

async function transcribe(msg: Extract<WhisperRequest, { type: "transcribe" }>) {
  const started = performance.now();
  const { id, audio, windows } = msg;
  for (let i = 0; i < windows.length; i++) {
    if (cancelled.delete(id)) return post({ type: "cancelled", id });
    const w = windows[i];
    if (w.silent) {
      post({ type: "window", id, window: i, windows: windows.length, segments: [] });
      continue;
    }
    const slice = audio.subarray(Math.floor(w.start * SR), Math.ceil(w.end * SR));
    let chunks: RawChunk[];
    const onText = (text: string) => post({ type: "partial", id, window: i, windows: windows.length, text });
    try {
      chunks = await runWindow(slice, onText);
    } catch (err) {
      if (device !== "webgpu") throw err;
      // WebGPU loaded but failed at run time (driver/feature gaps): switch to WASM once and retry this window.
      await loadWith("wasm", WASM_DTYPE);
      post({ type: "ready", device: "wasm", dtype: "fp32/q8", fellBack: true });
      chunks = await runWindow(slice, onText);
    }
    post({ type: "window", id, window: i, windows: windows.length, segments: chunksToSegments(chunks, w.start, w.end) });
  }
  post({ type: "done", id, ms: Math.round(performance.now() - started), device });
}

// Jobs run one at a time, in order.
let queue: Promise<void> = Promise.resolve();

self.onmessage = (e: MessageEvent<WhisperRequest>) => {
  const msg = e.data;
  if (msg.type === "cancel") {
    cancelled.add(msg.id);
    return;
  }
  queue = queue.then(async () => {
    try {
      loading ??= load();
      await loading;
      if (msg.type === "transcribe") await transcribe(msg);
    } catch (err) {
      loading = null;
      post({ type: "error", id: msg.type === "transcribe" ? msg.id : undefined, message: (err as Error)?.message || String(err) });
    }
  });
};
