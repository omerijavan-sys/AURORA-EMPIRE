import { useSyncExternalStore } from "react";

/**
 * Aurora AI's models. Each one is a different engine and way of answering on Aurora's servers (aurora-ai-chat):
 * the server keeps the list of real AI models behind each name, and falls back to the next if one is busy.
 * Aether-V1 is the everyday Aurora, the same as in Primegram X.
 */
export type ModelId = "aether" | "krypton" | "vortex" | "obsidian" | "apex";
export interface ModelInfo {
  id: ModelId;
  name: string;
  tagline: string;
  about: string;
  /** the cheapest plan that includes it (Free has Aether-V1 only) */
  plan: "free" | "premium" | "pro";
  /** how much of a plan's usage one question takes */
  units: number;
  /** gradient for its badge */
  tint: string;
}

export const MODELS: ModelInfo[] = [
  { id: "aether", name: "Aether-V1", tagline: "Clean, fast, everyday", about: "Aurora as she is in Primegram X. Quick, clear answers for anything, with fresh web results.", plan: "free", units: 1, tint: "from-cyan-300 to-sky-500" },
  { id: "krypton", name: "Krypton", tagline: "Crisp logic and code", about: "Fast and precise. Best for maths, logic puzzles, short scripts and quick fixes.", plan: "premium", units: 1, tint: "from-lime-300 to-emerald-500" },
  { id: "vortex", name: "Vortex-Coder", tagline: "Rapid software generation", about: "Built for writing whole programs, pages and features in one go, and for debugging.", plan: "premium", units: 2, tint: "from-orange-300 to-fuchsia-500" },
  { id: "obsidian", name: "Obsidian-1", tagline: "Deep reasoning", about: "Thinks longer before answering. For hard questions, analysis, planning and tricky engineering.", plan: "pro", units: 3, tint: "from-slate-300 to-violet-600" },
  { id: "apex", name: "Apex-1", tagline: "Our most capable", about: "Aurora's strongest model for the hardest problems. Slower, and uses more of your plan.", plan: "pro", units: 5, tint: "from-amber-200 to-rose-500" },
];
export const modelInfo = (id: string | null | undefined): ModelInfo => MODELS.find((m) => m.id === id) ?? MODELS[0];

const KEY = "aurora_ai_model", CODE_KEY = "aurora_ai_code_model";
const read = (k: string, d: ModelId): ModelId => { try { const v = localStorage.getItem(k); return MODELS.some((m) => m.id === v) ? (v as ModelId) : d; } catch { return d; } };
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
