/**
 * Each AI maker's own logo, for the model lists. The marks come from LobeHub's icon set (@lobehub/icons-static-svg, MIT),
 * which collects the companies' logos; Vite ships only the files imported here. Aurora's own models use Aurora AI's icon.
 * `maker` is what the server sends with each model: its provider, or on OpenRouter and Nvidia the part of the model's name
 * before the slash (meta, mistralai, moonshotai, qwen, x-ai…).
 */
import anthropic from "@lobehub/icons-static-svg/icons/claude-color.svg";
import gemini from "@lobehub/icons-static-svg/icons/gemini-color.svg";
import grok from "@lobehub/icons-static-svg/icons/grok.svg";
import openai from "@lobehub/icons-static-svg/icons/openai.svg";
import deepseek from "@lobehub/icons-static-svg/icons/deepseek-color.svg";
import groq from "@lobehub/icons-static-svg/icons/groq.svg";
import nvidia from "@lobehub/icons-static-svg/icons/nvidia-color.svg";
import meta from "@lobehub/icons-static-svg/icons/meta-color.svg";
import mistral from "@lobehub/icons-static-svg/icons/mistral-color.svg";
import kimi from "@lobehub/icons-static-svg/icons/kimi-color.svg";
import qwen from "@lobehub/icons-static-svg/icons/qwen-color.svg";
import zhipu from "@lobehub/icons-static-svg/icons/zhipu-color.svg";
import minimax from "@lobehub/icons-static-svg/icons/minimax-color.svg";
import stepfun from "@lobehub/icons-static-svg/icons/stepfun-color.svg";
import perplexity from "@lobehub/icons-static-svg/icons/perplexity-color.svg";
import cohere from "@lobehub/icons-static-svg/icons/cohere-color.svg";
import microsoft from "@lobehub/icons-static-svg/icons/microsoft-color.svg";
import nova from "@lobehub/icons-static-svg/icons/nova-color.svg";
import baidu from "@lobehub/icons-static-svg/icons/baidu-color.svg";
import bytedance from "@lobehub/icons-static-svg/icons/bytedance-color.svg";
import tencent from "@lobehub/icons-static-svg/icons/hunyuan-color.svg";
import liquid from "@lobehub/icons-static-svg/icons/liquid.svg";
import nous from "@lobehub/icons-static-svg/icons/nousresearch.svg";
import inflection from "@lobehub/icons-static-svg/icons/inflection.svg";
import ibm from "@lobehub/icons-static-svg/icons/ibm.svg";
import arcee from "@lobehub/icons-static-svg/icons/arcee-color.svg";
import openrouter from "@lobehub/icons-static-svg/icons/openrouter-color.svg";
import poolside from "@lobehub/icons-static-svg/icons/poolside-color.svg";
import ai21 from "@lobehub/icons-static-svg/icons/ai21.svg";
import reka from "@lobehub/icons-static-svg/icons/reka.svg";

const aurora = `${import.meta.env.BASE_URL}icon-192.png`;

const BY_MAKER: Record<string, string> = {
  aurora, anthropic, google: gemini, gemini, xai: grok, "x-ai": grok, openai, deepseek, "deepseek-ai": deepseek, groq, nvidia,
  meta, "meta-llama": meta, mistralai: mistral, mistral, moonshotai: kimi, qwen, alibaba: qwen, "z-ai": zhipu, zhipuai: zhipu, thudm: zhipu,
  minimaxai: minimax, minimax, "stepfun-ai": stepfun, stepfun, "perplexity-ai": perplexity, perplexity, cohere, microsoft,
  amazon: nova, baidu, bytedance, "bytedance-seed": bytedance, tencent, liquid, nousresearch: nous, inflection, "ibm-granite": ibm, ibm,
  "arcee-ai": arcee, openrouter, poolside, ai21, rekaai: reka,
};

/** The logo for a maker, or null for one without a logo here (the list then shows the model's initial). */
export const logoFor = (maker: string | undefined | null): string | null => (maker && BY_MAKER[maker.toLowerCase()]) || null;
