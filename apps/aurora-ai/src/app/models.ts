import { useSyncExternalStore } from "react";
import { getPlans, usePlans, type CatalogModel, type PlanId } from "./credits";

/**
 * Aurora AI's models (4.0). The list comes from the server (ai_models_list): Aurora's own five (Aether-V1, Krypton,
 * Vortex-Coder, Obsidian-1, Apex-1), and models from Anthropic, OpenAI, Google, xAI, DeepSeek, Groq and OpenRouter once
 * their keys are set on the server. Each has the plan that unlocks it and its credits per message.
 * Aether-V1 is the everyday Aurora, the same as in Primegram X.
 */
export type ModelId = string;
export interface ModelInfo {
  id: ModelId;
  name: string;
  tagline: string;
  about: string;
  provider: string;
  kind: "chat" | "image";
  /** the cheapest plan that includes it */
  plan: PlanId;
  /** credits a message costs (twice that for a chat over 8,000 tokens) */
  credits: number;
  /** gradient for its badge */
  tint: string;
}

/** Aurora's own models: longer descriptions and colours. */
const AURORA: Record<string, { about: string; tint: string }> = {
  aether: { about: "Aurora as she is in Primegram X. Quick, clear answers for anything, with fresh web results.", tint: "from-cyan-300 to-sky-500" },
  krypton: { about: "Fast and precise. Best for maths, logic puzzles, short scripts and quick fixes.", tint: "from-lime-300 to-emerald-500" },
  vortex: { about: "Built for writing whole programs, pages and features in one go, and for debugging.", tint: "from-orange-300 to-fuchsia-500" },
  obsidian: { about: "Thinks longer before answering. For hard questions, analysis, planning and tricky engineering.", tint: "from-slate-300 to-violet-600" },
  apex: { about: "Aurora's strongest model for the hardest problems. Slower, and uses more credits.", tint: "from-amber-200 to-rose-500" },
  "aurora-image": { about: "Draws a picture from your description.", tint: "from-pink-300 to-violet-500" },
};
const PROVIDER: Record<string, { label: string; tint: string }> = {
  anthropic: { label: "Anthropic", tint: "from-orange-200 to-amber-600" },
  openai: { label: "OpenAI", tint: "from-emerald-200 to-teal-600" },
  google: { label: "Google", tint: "from-sky-200 to-blue-600" },
  xai: { label: "xAI", tint: "from-zinc-200 to-zinc-500" },
  deepseek: { label: "DeepSeek", tint: "from-indigo-200 to-indigo-600" },
  groq: { label: "Groq", tint: "from-rose-200 to-red-500" },
  openrouter: { label: "OpenRouter", tint: "from-violet-200 to-purple-600" },
  nvidia: { label: "Nvidia", tint: "from-lime-200 to-green-600" },
  astria: { label: "Astria", tint: "from-fuchsia-200 to-pink-600" },
  aurora: { label: "Aurora", tint: "from-cyan-300 to-sky-500" },
};
export const providerLabel = (p: string) => PROVIDER[p]?.label ?? p;

const toInfo = (m: CatalogModel): ModelInfo => ({
  id: m.id, name: m.name, tagline: m.tagline, provider: m.provider, kind: m.kind, plan: m.min_plan, credits: m.credits,
  about: AURORA[m.id]?.about ?? `${m.tagline}. By ${providerLabel(m.provider)}.`,
  tint: AURORA[m.id]?.tint ?? PROVIDER[m.provider]?.tint ?? "from-slate-300 to-slate-500",
});
/** All switched-on models, as the server lists them. */
export const allModels = (): ModelInfo[] => getPlans().models.map(toInfo);
/** The chat models (not the picture ones), for the pickers. */
export const chatModels = (): ModelInfo[] => allModels().filter((m) => m.kind === "chat");
export function useChatModels(): ModelInfo[] { return usePlans().models.filter((m) => m.kind === "chat").map(toInfo); }
export const modelInfo = (id: string | null | undefined): ModelInfo => {
  const list = allModels();
  return list.find((m) => m.id === id) ?? list.find((m) => m.id === "aether") ?? toInfo(getPlans().models[0]);
};

const KEY = "aurora_ai_model", CODE_KEY = "aurora_ai_code_model";
const ID = /^[a-z0-9][a-z0-9-]{1,40}$/;
const read = (k: string, d: ModelId): ModelId => { try { const v = localStorage.getItem(k); return v && ID.test(v) ? v : d; } catch { return d; } };
let chatModel = read(KEY, "aether"), codeModel = read(CODE_KEY, "vortex");
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
const sub = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };

export const getModel = () => chatModel;
export const getCodeModel = () => codeModel;
export function setModel(id: ModelId) { chatModel = id; try { localStorage.setItem(KEY, id); } catch { /* ignore */ } emit(); }
export function setCodeModel(id: ModelId) { codeModel = id; try { localStorage.setItem(CODE_KEY, id); } catch { /* ignore */ } emit(); }
export const useModel = () => useSyncExternalStore(sub, getModel);
export const useCodeModel = () => useSyncExternalStore(sub, getCodeModel);
