/// <reference lib="webworker" />
// Runs the AI-image classifier off the main thread. Weights download once from the Hugging Face Hub and are kept in
// the browser's Cache Storage, as are the ONNX Runtime WASM binaries (env.useWasmCache).
import { AutoModelForImageClassification, AutoProcessor, RawImage, env, type PreTrainedModel, type Processor } from "@huggingface/transformers";
import { AI_MODEL_ID, type AiDevice, type AiEvent, type AiRequest } from "./ai-protocol.ts";

declare const self: DedicatedWorkerGlobalScope;

env.allowLocalModels = false;
env.useBrowserCache = true;
env.useWasmCache = true;

const post = (e: AiEvent) => self.postMessage(e);

let loading: Promise<void> | null = null;
let model: PreTrainedModel | null = null;
let processor: Processor | null = null;
let device: AiDevice = "wasm";

async function webgpuPlan(): Promise<{ device: AiDevice; dtype: "q4f16" | "q4" } | null> {
  const gpu = (self.navigator as Navigator & { gpu?: { requestAdapter(): Promise<{ features: Set<string> } | null> } }).gpu;
  if (!gpu) return null;
  try {
    const adapter = await gpu.requestAdapter();
    if (!adapter) return null;
    return { device: "webgpu", dtype: adapter.features.has("shader-f16") ? "q4f16" : "q4" };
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
    post({ type: "progress", loaded, total, file: p.file });
  };
}

async function loadWith(target: AiDevice, dtype: string) {
  const progress_callback = progressTracker();
  processor = await AutoProcessor.from_pretrained(AI_MODEL_ID, { progress_callback });
  model = await AutoModelForImageClassification.from_pretrained(AI_MODEL_ID, {
    device: target,
    dtype: dtype as "q8",
    progress_callback,
  });
  device = target;
}

async function load() {
  const plan = await webgpuPlan();
  if (plan) {
    try {
      await loadWith(plan.device, plan.dtype);
      post({ type: "ready", device: "webgpu", dtype: plan.dtype, fellBack: false });
      return;
    } catch {
      model = null;
    }
  }
  await loadWith("wasm", "q8");
  post({ type: "ready", device: "wasm", dtype: "q8", fellBack: Boolean(plan) });
}

async function classify(image: Blob) {
  const raw = await RawImage.fromBlob(image);
  const inputs = await processor!(raw.rgb());
  const output = (await model!(inputs)) as { logits: { data: ArrayLike<number> } };
  const logit = Number(output.logits.data[0]);
  // One output unit: sigmoid(logit) is the model's probability that the image is AI-generated.
  return { logit, probabilityAi: 1 / (1 + Math.exp(-logit)) };
}

self.onmessage = async (e: MessageEvent<AiRequest>) => {
  const msg = e.data;
  try {
    loading ??= load();
    await loading;
    if (msg.type !== "classify") return;
    const started = performance.now();
    let result;
    try {
      result = await classify(msg.image);
    } catch (err) {
      if (device !== "webgpu") throw err;
      // WebGPU loaded but failed at run time (driver/feature gaps): retry once on WASM.
      await loadWith("wasm", "q8");
      post({ type: "ready", device: "wasm", dtype: "q8", fellBack: true });
      result = await classify(msg.image);
    }
    post({ type: "result", id: msg.id, ...result, ms: Math.round(performance.now() - started), device });
  } catch (err) {
    loading = null;
    post({ type: "error", id: msg.type === "classify" ? msg.id : undefined, message: (err as Error)?.message || String(err) });
  }
};
