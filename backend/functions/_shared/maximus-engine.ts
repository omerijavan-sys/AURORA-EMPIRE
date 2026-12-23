/**
 * Maximus Engine LTE500: the router behind Maximus Code (Aurora AI's coding tool).
 *
 * For every request it works out which part of a coding job is being asked for (planning, new code, editing, debugging,
 * explaining, UI, a quick snippet, or reading a screenshot), then sends it to the models best at that part, best first.
 * Models whose last health test failed (ai_model_health, within a day) are moved out of the way; models never tested come
 * after the ones that passed. Big builds on Lite and Pro get a planning stage first: a reasoning model writes a short plan
 * and the coding model follows it.
 *
 * Three versions, one per plan:
 *  - Maximus Code Free (maximus-free): only models on Aurora AI's Free plan.
 *  - Maximus Code Lite (maximus-lite): Free and Lite models.
 *  - Maximus Code Pro (maximus-pro): Free, Lite and Pro models, with the strongest coders first.
 *
 * The routes name rows of ai_models by id; the provider and its model name are read from that table, so a row that is
 * switched to another provider model keeps working here. This module has no I/O: aurora-ai-chat reads the rows and the
 * health and builds the provider calls.
 */

export type Tier = "free" | "lite" | "pro";
export type Task = "plan" | "build" | "edit" | "debug" | "explain" | "ui" | "quick" | "photo";

export const MAXIMUS: Record<string, { tier: Tier; name: string }> = {
  "maximus-free": { tier: "free", name: "Maximus Code Free" },
  "maximus-lite": { tier: "lite", name: "Maximus Code Lite" },
  "maximus-pro": { tier: "pro", name: "Maximus Code Pro" },
};
export const isMaximus = (id: string): boolean => Object.prototype.hasOwnProperty.call(MAXIMUS, id);
export const ENGINE = "Maximus Engine LTE500";

/** What each part of the job is called in the app. */
export const TASK_LABEL: Record<Task, string> = {
  plan: "Planning", build: "New code", edit: "Editing", debug: "Debugging", explain: "Explaining", ui: "UI and design", quick: "Quick code", photo: "Reading a screenshot",
};

// ai_models ids (see the live catalog). Free-plan models only in "free"; "lite" adds Lite-plan models; "pro" adds Pro.
const KRYPTON = "krypton", AETHER = "aether", VORTEX = "vortex";
const NANO = "nv-nvidia-nemotron-3-nano-omni-30b-c2a31d", SUPER = "nv-nvidia-nemotron-3-5-super-vl-120b-a12b", ULTRA = "nv-nvidia-nemotron-3-ultra-550b-a55b";
const LLAMA = "or-meta-llama-llama-4-maverick", DSV = "deepseek-free", EMBER = "or-meta-muse-ember-1-1", FLASH = "gemini-flash";
const MISTRAL = "or-mistralai-mistral-large-4-0", KIMI = "or-moonshotai-kimi-k3-1-pro", QWEN = "or-qwen-qwen4-max", DSR = "deepseek-r1";
const GROK = "or-x-ai-grok-4-7", GPRO = "gemini-pro", SPARK = "or-meta-muse-spark-1-3", GPT = "oa-gpt-5-5", SONNET = "sonnet";
const OPUS = "opus", HAIKU = "haiku";

/**
 * The models for each part of the job, best first. Why each leads:
 *  - plan: reasoning models (Opus, DeepSeek R, Qwen Max, Nemotron Ultra, Nemotron Nano's reasoning mode).
 *  - build: the strongest whole-file coders (Sonnet, GPT, Kimi K3.1, Qwen Max, DeepSeek V).
 *  - edit: models that follow existing code closely and change only what was asked (Sonnet, Mistral Large, Kimi).
 *  - debug: models that reason step by step about causes (Opus, DeepSeek R, Qwen Max, Grok, Nemotron).
 *  - explain: clear writers that are cheap and quick (Mistral Large, Gemini Flash, Muse).
 *  - ui: models with good taste in HTML, CSS and React (Sonnet, Gemini Pro, Kimi, Gemini Flash).
 *  - quick: the fastest answers (Aurora Fast, Gemini Flash, Haiku).
 *  - photo: vision models (Gemini, Nemotron VL and Omni, Claude).
 */
export const ROUTES: Record<Tier, Record<Task, string[]>> = {
  free: {
    plan: [DSV, NANO, FLASH, KRYPTON],
    build: [DSV, FLASH, LLAMA, KRYPTON],
    edit: [DSV, FLASH, KRYPTON, LLAMA],
    debug: [NANO, DSV, FLASH, KRYPTON],
    explain: [FLASH, LLAMA, EMBER, DSV],
    ui: [FLASH, DSV, LLAMA],
    quick: [KRYPTON, FLASH, DSV],
    photo: [FLASH, NANO],
  },
  lite: {
    plan: [QWEN, DSR, KIMI, MISTRAL, DSV],
    build: [KIMI, QWEN, GPT, GROK, VORTEX, DSV],
    edit: [MISTRAL, KIMI, SONNET, DSV, FLASH],
    debug: [DSR, QWEN, GROK, KIMI, NANO],
    explain: [MISTRAL, SPARK, FLASH, LLAMA],
    ui: [KIMI, GPRO, SONNET, GROK, FLASH],
    quick: [FLASH, MISTRAL, KRYPTON, HAIKU],
    photo: [GPRO, SUPER, FLASH, NANO],
  },
  pro: {
    plan: [OPUS, DSR, QWEN, ULTRA, KIMI],
    build: [SONNET, GPT, KIMI, QWEN, GROK, DSV],
    edit: [SONNET, KIMI, MISTRAL, GPT, DSV],
    debug: [OPUS, DSR, QWEN, ULTRA, GROK, KIMI],
    explain: [SONNET, GROK, MISTRAL, SPARK, FLASH],
    ui: [SONNET, GPRO, KIMI, GROK, FLASH],
    quick: [HAIKU, FLASH, GROK, MISTRAL, KRYPTON],
    photo: [GPRO, SONNET, SUPER, FLASH],
  },
};
/** The planning stage's models (Lite and Pro only), best first. */
export const PLANNERS: Record<Tier, string[]> = {
  free: [],
  lite: [QWEN, KIMI, DSV],
  pro: [OPUS, DSR, QWEN, ULTRA, KIMI],
};
/** Every model a tier may use, for reading their rows and health in one go. */
export function poolOf(tier: Tier): string[] {
  return [...new Set([...Object.values(ROUTES[tier]).flat(), ...PLANNERS[tier]])];
}

/** How each part of the job should be answered, added to the coding model's instructions. */
export const TASK_NOTE: Record<Task, string> = {
  plan: "This part of the job is planning. Lay out the architecture, the files and what each holds, the data model, the steps in order, and the risks and edge cases. Use code only for short sketches.",
  build: "This part of the job is writing new code. Write complete, working, production-quality code: whole files rather than fragments, the file name and language on each fenced block, input checks and error handling, and no placeholders or TODOs. Keep explanations short and outside the code.",
  edit: "This part of the job is changing existing code. Change only what was asked and keep everything else exactly as it is (names, style, comments). Show each changed file whole, or a clear before and after for a small change, and say in a line what changed.",
  debug: "This part of the job is debugging. Find the root cause first and say it in a sentence or two, then give the fix as working code, then how to check that it's fixed. Don't guess: if something you need isn't shown, say what to look at.",
  explain: "This part of the job is explaining code. Explain clearly and in order, with short examples, at the level the person writes at. Point out bugs or risks you notice.",
  ui: "This part of the job is user interface. Build polished, responsive, accessible UI: semantic HTML, mobile first, good spacing and contrast, keyboard and screen-reader friendly, and complete files that run as given.",
  quick: "This part of the job is a quick code answer. Lead with the code, keep it short and correct, and add a line of explanation only if it helps.",
  photo: "This part of the job starts from a picture (a screenshot, an error, a design or a diagram). Read it carefully, say what it shows that matters, then do what the person asks from it.",
};

export type Route = { task: Task; label: string; big: boolean; plan: boolean; reason: string };

const has = (re: RegExp, s: string) => re.test(s);
const DEBUG = /\b(error|errors|bug|bugs|broken|crash(es|ed|ing)?|exception|traceback|stack ?trace|not working|doesn'?t work|isn'?t working|won'?t (run|work|start|compile|load)|fail(s|ed|ing)?|undefined is not|is not defined|cannot read|null ?pointer|segfault|typeerror|syntaxerror|referenceerror|valueerror|keyerror|nameerror|warning:|debug|why (does|is|isn'?t|doesn'?t|am i getting))\b/i;
const PLAN = /\b(plan|planning|architect(ure)?|system design|design (the|a|an|my) (system|database|schema|api|backend|architecture)|database schema|data model|roadmap|approach|best way to (structure|organi[sz]e|build)|which (stack|framework|database|language|library)|tech stack|how should i (structure|build|organi[sz]e)|scal(e|ing|able) to)\b/i;
const UI = /\b(ui|ux|css|tailwind|html|layout|front-?end|landing page|web ?page|homepage|screen|component|navbar|button|modal|animation|responsive|styl(e|es|ing)|react|vue|svelte|next\.?js|figma|dark mode|glass(morphism)?|design)\b/i;
const EDIT = /\b(refactor|rename|change|update|modify|edit|improve|optimi[sz]e|clean ?up|tidy|convert|port|migrate|rewrite|simplify|add (a |an |the )?[\w-]+( [\w-]+)? (to|into|in) (my|this|the|it))\b/i;
const BUILD = /\b(build|create|make|write|generate|implement|code|develop|scaffold|set ?up|app|website|site|script|function|class|api|endpoint|bot|program|game|cli|extension|plugin|backend|server)\b/i;
const EXPLAIN = /\b(explain|what (is|does|are|do)|how (does|do|is)|difference between|vs\.?|versus|review|understand|meaning of|teach me|walk me through|why is)\b/i;
const BIG = /\b(full|complete|whole|entire|from scratch|production|platform|dashboard|saas|multi(ple)?[- ](file|page|screen)s?|end[- ]to[- ]end|e-?commerce|marketplace|social (media|network)|clone)\b/i;

/**
 * Which part of a coding job the latest question is. `codeBefore`: the chat already holds code (so "make it blue" is an
 * edit, not new code). Rules, not a model call, so routing costs nothing and takes no time.
 */
export function classify(question: string, o: { photo?: boolean; codeBefore?: boolean } = {}): Route {
  const q = question.slice(0, 6000);
  const fenced = /```/.test(q);
  const words = q.trim().split(/\s+/).filter(Boolean).length;
  const big = q.length > 600 || has(BIG, q) || (has(BUILD, q) && /\b(app|website|platform|system|game)\b/i.test(q) && words > 12);
  let task: Task, reason: string;
  if (o.photo) { task = "photo"; reason = "a picture is attached"; }
  else if (has(DEBUG, q)) { task = "debug"; reason = "it mentions an error or something not working"; }
  else if (has(PLAN, q) && !fenced) { task = "plan"; reason = "it asks for a plan or architecture"; }
  else if (has(EXPLAIN, q) && !has(EDIT, q) && !(has(BUILD, q) && /^(write|build|create|make|generate|implement|code)\b/i.test(q.trim()))) { task = "explain"; reason = "it asks to explain or review"; }
  else if (has(EDIT, q) && (fenced || o.codeBefore)) { task = has(UI, q) ? "ui" : "edit"; reason = "it changes code that's already there"; }
  else if (has(BUILD, q) || fenced) { task = has(UI, q) ? "ui" : "build"; reason = has(UI, q) ? "it asks for interface code" : "it asks for new code"; }
  else if (has(UI, q)) { task = "ui"; reason = "it's about the interface"; }
  else if (has(EDIT, q) && o.codeBefore !== false) { task = "edit"; reason = "it asks for a change"; }
  else { task = words <= 25 ? "quick" : "build"; reason = words <= 25 ? "a short question" : "a longer coding ask"; }
  return { task, label: TASK_LABEL[task], big, plan: big && (task === "build" || task === "ui"), reason };
}

export type Health = { ok: boolean; tested_at: string };

/**
 * The models to try for this part of the job, best first, after health: models that passed their last test (within a
 * day) keep their order at the front, then models with no recent test, then (only when nothing else is left) models whose
 * last test failed. `enabled` is the set of switched-on rows; anything else is left out.
 */
export function order(ids: string[], health: Map<string, Health>, enabled: Set<string>, now = Date.now()): string[] {
  const day = 24 * 3600 * 1000;
  const live = ids.filter((id) => enabled.has(id));
  const recent = (id: string) => { const h = health.get(id); return h && now - Date.parse(h.tested_at) < day ? h : null; };
  const good = live.filter((id) => recent(id)?.ok === true);
  const unknown = live.filter((id) => !recent(id));
  const bad = live.filter((id) => recent(id)?.ok === false);
  return good.length + unknown.length ? [...good, ...unknown] : bad;
}

/** The planning stage's instructions. Its answer goes to the coding model as a note. */
export const PLANNER_SYSTEM = `You are the planning stage of ${ENGINE} in Aurora AI's Maximus Code. Another model will write the code from your plan. Write a short, concrete plan for the person's request: the files to create (path and purpose), the main components, functions and data shapes, the order to build them in, and the edge cases to handle. Numbered list, at most 25 lines, no code, no greeting.`;
/** The note that hands the plan to the coding model. */
export const planNote = (plan: string, by: string) => `${ENGINE} planned this job first (plan by ${by}). Follow the plan unless part of it is wrong, in which case do the right thing and say so in one line. Don't repeat the plan back; write the code.\n\nPlan:\n${plan.trim().slice(0, 6000)}`;
/** The identity note for the coding model. */
export const identityNote = (name: string, r: Route) => `You are answering as ${name}, Aurora AI's coding tool. ${ENGINE} chose you for this part of the job (${r.label.toLowerCase()}). ${TASK_NOTE[r.task]} ${ENGINE} switches between coding models for each part of a job; say so if asked how you work.`;
