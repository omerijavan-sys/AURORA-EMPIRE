export const AI_MODEL_ID = "onnx-community/CommunityForensics-DeepfakeDet-ViT-ONNX";
export const AI_MODEL_LABEL = "Community Forensics DeepfakeDet (ViT-Small, MIT)";
export const AI_MODEL_URL = "https://huggingface.co/onnx-community/CommunityForensics-DeepfakeDet-ViT-ONNX";

export type AiDevice = "webgpu" | "wasm";

export type AiRequest = { type: "load" } | { type: "classify"; id: number; image: Blob };

export type AiEvent =
  | { type: "progress"; loaded: number; total: number; file: string }
  | { type: "ready"; device: AiDevice; dtype: string; fellBack: boolean }
  | { type: "result"; id: number; probabilityAi: number; logit: number; ms: number; device: AiDevice }
  | { type: "error"; id?: number; message: string };
