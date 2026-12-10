export const WHISPER_MODEL_ID = "onnx-community/whisper-tiny.en";
export const WHISPER_MODEL_LABEL = "Whisper tiny.en (OpenAI, MIT) via ONNX";
/** Pinned, self-contained ESM build. Keep in step with the @huggingface/transformers version in package.json (types). */
export const TRANSFORMERS_VERSION = "4.3.2";
export const TRANSFORMERS_URL = `https://cdn.jsdelivr.net/npm/@huggingface/transformers@${TRANSFORMERS_VERSION}/dist/transformers.min.js`;
export const WHISPER_MODEL_URL = "https://huggingface.co/onnx-community/whisper-tiny.en";

export type Device = "webgpu" | "wasm";

export interface WindowSpec {
  start: number; // seconds
  end: number; // seconds
  silent: boolean;
}

export type WhisperRequest =
  | { type: "load" }
  /** `audio` is 16 kHz mono PCM, transferred (not copied) to the worker. */
  | { type: "transcribe"; id: string; audio: Float32Array; windows: WindowSpec[] }
  | { type: "cancel"; id: string };

export type WhisperEvent =
  | { type: "download"; loaded: number; total: number; file: string }
  | { type: "ready"; device: Device; dtype: string; fellBack: boolean }
  | { type: "partial"; id: string; window: number; windows: number; text: string }
  | { type: "window"; id: string; window: number; windows: number; segments: { start: number; end: number; text: string }[] }
  | { type: "done"; id: string; ms: number; device: Device }
  | { type: "cancelled"; id: string }
  | { type: "error"; id?: string; message: string };
