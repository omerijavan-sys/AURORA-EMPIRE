import { useSyncExternalStore } from "react";
import { getPlans, usePlans, type CatalogModel, type PlanId } from "./credits";
import { logoFor } from "./logos";

/**
 * Aurora AI's models (4.0). The list comes from the server (ai_models_list): Aurora's own five (Aether-V1, Krypton,
 * Vortex-Coder, Obsidian-1, Apex-1), Aurora AI's picks from other makers, and every chat model the server's keys reach
 * at Anthropic, OpenAI, Google, xAI, OpenRouter, Nvidia, DeepSeek and Groq (read by aurora-ai-models). Each has the
 * plan that unlocks it and its credits per message. The picker groups them by maker.
 * Aurora Auto (id aether) is the everyday Aurora, the same as in Primegram X. The picker shows the models with a
 * `featured` place, in that order; Settings, All models has every one, grouped by maker.
 */
export type ModelId = string;
export interface ModelInfo {
  id: ModelId;
  /** Aurora AI's own picks ("manual") or read from the provider with the server's key ("sync") */
  source: "manual" | "sync";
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
  /** its place in the model picker, or null when it's only under Settings, All models */
  featured: number | null;
  /** its maker's logo, or null */
  logo: string | null;
  /** its last test got no answer */
  down: boolean;
}

/** Aurora's own models: longer descriptions and colours. */
const AURORA: Record<string, { about: string; tint: string }> = {
  aether: { about: "Aurora as she is in Primegram X. Picks the right model for anything, with fresh web results.", tint: "from-cyan-300 to-sky-500" },
  krypton: { about: "Fast and precise. Best for quick answers, maths, logic puzzles and short scripts.", tint: "from-lime-300 to-emerald-500" },
  vortex: { about: "Built for writing whole programs, pages and features in one go, and for debugging.", tint: "from-orange-300 to-fuchsia-500" },
  obsidian: { about: "Thinks longer before answering. For hard questions, analysis, planning and tricky engineering.", tint: "from-slate-300 to-violet-600" },
  apex: { about: "Aurora's strongest model for the hardest problems. Slower, and uses more credits.", tint: "from-amber-200 to-rose-500" },
  "aurora-image": { about: "Draws a picture from your description.", tint: "from-pink-300 to-violet-500" },
  // Maximus Code: Maximus Engine LTE500 sends each part of a coding job to the model best at it
  "maximus-free": { about: "Maximus Engine LTE500 picks the best free model for each part of your coding job: planning, new code, edits, debugging, UI or explaining.", tint: "from-emerald-300 to-cyan-500" },
  "maximus-lite": { about: "Maximus Engine LTE500 switches between strong coding models for each part of the job, and plans big builds before writing them.", tint: "from-cyan-300 to-indigo-500" },
  "maximus-pro": { about: "Maximus Engine LTE500 with the strongest coders: plans big builds with a reasoning model, then hands each part to the model best at it.", tint: "from-indigo-300 to-fuchsia-500" },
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

/** The picker's groups, one per AI maker, by the name people know them by. */
export const GROUPS: { id: string; label: string }[] = [
  { id: "aurora", label: "Aurora" }, { id: "anthropic", label: "Claude" }, { id: "google", label: "Gemini" }, { id: "xai", label: "Grok" },
  { id: "openai", label: "OpenAI" }, { id: "openrouter", label: "OpenRouter" }, { id: "nvidia", label: "Nvidia" },
  { id: "deepseek", label: "DeepSeek" }, { id: "groq", label: "Groq" }, { id: "astria", label: "Astria" },
];
export const groupLabel = (p: string) => GROUPS.find((g) => g.id === p)?.label ?? providerLabel(p);
/** Models grouped by maker, in GROUPS order, each group in the server's order (Aurora's picks first). */
export function groupModels(models: ModelInfo[]): { id: string; label: string; models: ModelInfo[] }[] {
  const known = GROUPS.map((g) => ({ ...g, models: models.filter((m) => m.provider === g.id) }));
  const other = [...new Set(models.map((m) => m.provider).filter((p) => !GROUPS.some((g) => g.id === p)))]
    .map((p) => ({ id: p, label: providerLabel(p), models: models.filter((m) => m.provider === p) }));
  return [...known, ...other].filter((g) => g.models.length);
}

const toInfo = (m: CatalogModel): ModelInfo => ({
  id: m.id, source: m.source === "sync" ? "sync" : "manual", name: m.name, tagline: m.tagline, provider: m.provider, kind: m.kind, plan: m.min_plan, credits: m.credits,
  about: AURORA[m.id]?.about ?? `${m.tagline}. By ${providerLabel(m.provider)}.`,
  tint: AURORA[m.id]?.tint ?? PROVIDER[m.provider]?.tint ?? "from-slate-300 to-slate-500",
  featured: typeof m.featured === "number" ? m.featured : null, logo: logoFor(m.maker ?? m.provider), down: !!m.down,
});
/** All switched-on models, as the server lists them. */
export const allModels = (): ModelInfo[] => getPlans().models.map(toInfo);
/** The chat models (not the picture ones), for the pickers. */
export const chatModels = (): ModelInfo[] => allModels().filter((m) => m.kind === "chat");
export function useChatModels(): ModelInfo[] { return usePlans().models.filter((m) => m.kind === "chat").map(toInfo); }
/** The picker's models, in the chosen order. */
export const featuredOf = (models: ModelInfo[]) => models.filter((m) => m.featured !== null).sort((a, b) => a.featured! - b.featured!);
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
