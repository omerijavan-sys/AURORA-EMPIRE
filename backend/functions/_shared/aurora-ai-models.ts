/**
 * Aurora AI's model lists, read from each provider with the key set on the server (the keys never leave it).
 * Every chat model a key can reach is added to ai_models, grouped by its provider: Claude (Anthropic), Gemini (Google),
 * Grok (xAI), OpenAI, OpenRouter, Nvidia, DeepSeek and Groq. Each new model gets a starting plan and credit cost from
 * the price list in Aurora AI 4.0 (cheap 1, mid 5, Opus class 20, Fable class 50); an admin can change both later,
 * and a later sync keeps what the admin set.
 * Pure helpers (no Deno, no database), so the tests can run them directly.
 */

export type Provider = "anthropic" | "openai" | "google" | "xai" | "openrouter" | "nvidia" | "groq" | "deepseek";
export type PlanId = "free" | "lite" | "pro" | "ultra" | "max";
export interface SyncedModel { id: string; name: string; provider_model: string; min_plan: PlanId; credits: number; tagline: string; sort: number }
export interface ProviderResult { provider: Provider; has_key: boolean; ok: boolean; error: string | null; models: SyncedModel[] }

/** Which environment variable holds each provider's key. */
export const KEY_ENV: Record<Provider, string[]> = {
  anthropic: ["ANTHROPIC_API_KEY"],
  openai: ["OPENAI_API_KEY"],
  google: ["GEMINI_API_KEY"],
  xai: ["XAI_API_KEY"],
  openrouter: ["OPENROUTER_API_KEY"],
  nvidia: ["NVIDIA_API_KEY"],
  groq: ["GROQ_API_KEY"],
  deepseek: ["DEEPSEEK_API_KEY"],
};
export const PROVIDERS = Object.keys(KEY_ENV) as Provider[];

const PREFIX: Record<Provider, string> = { anthropic: "cl", openai: "oa", google: "gm", xai: "xai", openrouter: "or", nvidia: "nv", groq: "gq", deepseek: "ds" };
const RANK: Record<PlanId, number> = { free: 0, lite: 1, pro: 2, ultra: 3, max: 4 };

/** FNV-1a, 6 hex digits: keeps long ids short and still unique. */
function hash6(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, "0").slice(0, 6);
}
/** The catalog id for a provider's model: lowercase letters, digits and dashes, 2 to 41 long (ai_models' rule). */
export function modelId(provider: Provider, providerModel: string): string {
  const slug = providerModel.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  const id = `${PREFIX[provider]}-${slug}`;
  if (id.length <= 41) return id;
  return `${id.slice(0, 34).replace(/-+$/, "")}-${hash6(providerModel)}`;
}

const cap = (s: string) => s ? s[0].toUpperCase() + s.slice(1) : s;
/** A readable name from an id such as "gpt-4.1-mini" (GPT-4.1 mini) or "meta/llama-3.3-70b-instruct" (Llama 3.3 70b instruct). */
export function prettyName(id: string): string {
  const base = id.includes("/") ? id.slice(id.lastIndexOf("/") + 1) : id;
  const parts = base.replace(/:free$/, "").split(/[-_]/).filter(Boolean);
  if (!parts.length) return id;
  const first = parts[0].toLowerCase();
  if ((first === "gpt" || first === "chatgpt") && parts.length > 1) {
    return [`${first === "gpt" ? "GPT" : "ChatGPT"}-${parts[1]}`, ...parts.slice(2)].join(" ");
  }
  if (first === "deepseek") return ["DeepSeek", ...parts.slice(1)].join(" ");
  return [cap(parts[0]), ...parts.slice(1)].join(" ");
}

const tier = (plan: PlanId, credits: number) => ({ plan, credits });
/**
 * A new model's starting plan and credits, by name (and, on OpenRouter, by its price per million answer tokens).
 * Follows the plans: Free has the fast and free models, Lite adds Sonnet, GPT mini, Gemini Pro and Grok mini,
 * Pro adds Opus, GPT-5, o-series reasoning and Gemini Ultra, Ultra adds Fable.
 */
export function classify(provider: Provider, id: string, priceOutPerM?: number, free?: boolean): { plan: PlanId; credits: number } {
  const m = id.toLowerCase();
  switch (provider) {
    case "anthropic":
      if (/fable|mythos/.test(m)) return tier("ultra", 50);
      if (/opus/.test(m)) return tier("pro", 20);
      if (/haiku/.test(m)) return tier("free", 1);
      return tier("lite", 5);
    case "google":
      if (/ultra/.test(m)) return tier("pro", 20);
      if (/pro/.test(m) && !/flash/.test(m)) return tier("lite", 5);
      return tier("free", 1);
    case "openai":
      if (/nano|mini/.test(m) || /^gpt-3\.5/.test(m)) return tier("lite", 1);
      if (/^o\d/.test(m) || /^gpt-5/.test(m)) return tier("pro", 20);
      return tier("lite", 5);
    case "xai":
      if (/mini|fast/.test(m)) return tier("lite", 1);
      return tier("lite", 5);
    case "deepseek":
      return /reason|r1/.test(m) ? tier("pro", 5) : tier("free", 1);
    case "groq":
    case "nvidia":
      return tier("free", 1);
    case "openrouter": {
      if (free || m.endsWith(":free")) return tier("free", 1);
      const p = priceOutPerM ?? 0;
      if (p <= 0) return tier("free", 1);
      if (p <= 2) return tier("lite", 1);
      if (p <= 16) return tier("lite", 5);
      if (p <= 40) return tier("pro", 20);
      return tier("ultra", 50);
    }
  }
}

const make = (provider: Provider, pm: string, name: string, tagline: string, priceOutPerM?: number, free?: boolean): SyncedModel => {
  const t = classify(provider, pm, priceOutPerM, free);
  return { id: modelId(provider, pm), name: name.trim().slice(0, 80) || pm, provider_model: pm, min_plan: t.plan, credits: t.credits, tagline: tagline.slice(0, 120), sort: 1000 + RANK[t.plan] * 100 };
};

// ---------------------------------------------------------------- what counts as a chat model
const OPENAI_CHAT = /^(gpt-|o\d|chatgpt-)/;
const OPENAI_SKIP = /audio|realtime|tts|transcribe|image|search|instruct|codex|-pro\b|deep-research|computer-use|embedding|moderation|dall-e|whisper|babbage|davinci|oss/;
const DATED = /-\d{4}-\d{2}-\d{2}$|-\d{4}$/;
const GOOGLE_SKIP = /embedding|aqa|image|tts|audio|live|veo|imagen|robotics|computer-use|gemma|learnlm/;
const XAI_SKIP = /image|imagine|video/;
const NVIDIA_SKIP = /embed|rerank|reward|guard|safety|clip|parse|retriev|deplot|kosmos|paligemma|vila|neva|fuyu|sdxl|flux|stable-diffusion|whisper|tts|asr|riva|cosmos|ocdr|ocr|grounding|detect|pii|bge|arctic|streampetr|synthetic|usdcode|usdsearch|topic-control|gliner|segformer|sparsedrive|bevformer|calibration|nemotron-parse|translate/;
const GROQ_SKIP = /whisper|tts|playai|orpheus|guard|distil/;
const OR_SKIP = /embed|moderation|guard/;

/** One provider's chat models. `get` fetches a JSON document (with the key already in it). */
// deno-lint-ignore no-explicit-any
export async function listProvider(provider: Provider, key: string, get: (url: string, headers: Record<string, string>) => Promise<any>): Promise<SyncedModel[]> {
  const bearer = { Authorization: `Bearer ${key}` };
  const out: SyncedModel[] = [];
  switch (provider) {
    case "anthropic": {
      let after = "";
      for (let page = 0; page < 10; page++) {
        const d = await get(`https://api.anthropic.com/v1/models?limit=1000${after ? `&after_id=${encodeURIComponent(after)}` : ""}`, { "x-api-key": key, "anthropic-version": "2023-06-01" });
        for (const m of d?.data ?? []) if (typeof m?.id === "string") out.push(make(provider, m.id, String(m.display_name ?? prettyName(m.id)), "Claude by Anthropic"));
        if (!d?.has_more || !d?.last_id) break;
        after = String(d.last_id);
      }
      break;
    }
    case "openai": {
      const d = await get("https://api.openai.com/v1/models", bearer);
      for (const m of d?.data ?? []) {
        const id = String(m?.id ?? "");
        if (OPENAI_CHAT.test(id) && !OPENAI_SKIP.test(id) && !DATED.test(id)) out.push(make(provider, id, prettyName(id), "By OpenAI"));
      }
      break;
    }
    case "google": {
      let token = "";
      for (let page = 0; page < 10; page++) {
        const d = await get(`https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000${token ? `&pageToken=${encodeURIComponent(token)}` : ""}`, { "x-goog-api-key": key });
        for (const m of d?.models ?? []) {
          const id = String(m?.name ?? "").replace(/^models\//, "");
          const methods: string[] = Array.isArray(m?.supportedGenerationMethods) ? m.supportedGenerationMethods : [];
          if (/^gemini/.test(id) && methods.includes("generateContent") && !GOOGLE_SKIP.test(id)) out.push(make(provider, id, String(m.displayName ?? prettyName(id)), "Gemini by Google"));
        }
        if (!d?.nextPageToken) break;
        token = String(d.nextPageToken);
      }
      break;
    }
    case "xai": {
      const d = await get("https://api.x.ai/v1/models", bearer);
      for (const m of d?.data ?? []) {
        const id = String(m?.id ?? "");
        if (/^grok/.test(id) && !XAI_SKIP.test(id)) out.push(make(provider, id, prettyName(id), "Grok by xAI"));
      }
      break;
    }
    case "openrouter": {
      const d = await get("https://openrouter.ai/api/v1/models", bearer);
      for (const m of d?.data ?? []) {
        const id = String(m?.id ?? "");
        const outMods: unknown = m?.architecture?.output_modalities;
        const textOut = Array.isArray(outMods) ? outMods.includes("text") : /->.*text/.test(String(m?.architecture?.modality ?? "text->text"));
        const pIn = Number(m?.pricing?.prompt ?? 0), pOut = Number(m?.pricing?.completion ?? 0);
        if (!id || !textOut || OR_SKIP.test(id) || id === "openrouter/auto" || pIn < 0 || pOut < 0 || !Number.isFinite(pOut)) continue;
        const free = id.endsWith(":free") || (pIn === 0 && pOut === 0);
        const maker = id.split("/")[0];
        out.push(make(provider, id, String(m?.name ?? prettyName(id)), `${free ? "Free" : "By " + maker} through OpenRouter`, pOut * 1e6, free));
      }
      break;
    }
    case "nvidia": {
      const d = await get("https://integrate.api.nvidia.com/v1/models", bearer);
      for (const m of d?.data ?? []) {
        const id = String(m?.id ?? "");
        if (id && !NVIDIA_SKIP.test(id.toLowerCase())) out.push(make(provider, id, prettyName(id), `${id.includes("/") ? `By ${id.split("/")[0]} on` : "On"} Nvidia`));
      }
      break;
    }
    case "groq": {
      const d = await get("https://api.groq.com/openai/v1/models", bearer);
      for (const m of d?.data ?? []) {
        const id = String(m?.id ?? "");
        if (id && m?.active !== false && !GROQ_SKIP.test(id.toLowerCase())) out.push(make(provider, id, prettyName(id), "Very fast answers on Groq"));
      }
      break;
    }
    case "deepseek": {
      const d = await get("https://api.deepseek.com/models", bearer);
      for (const m of d?.data ?? []) {
        const id = String(m?.id ?? "");
        if (/^deepseek/.test(id)) out.push(make(provider, id, prettyName(id), "By DeepSeek"));
      }
      break;
    }
  }
  // one row per id (two names for one model, or a hash clash, keep the first)
  const seen = new Set<string>();
  return out.filter((m) => !seen.has(m.id) && seen.add(m.id));
}
