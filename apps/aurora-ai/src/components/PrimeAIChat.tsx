import { noteTurn } from "@/services/auroraPersona";
import { mediaStorage } from "@/lib/mediaStorage";
import { authHeader } from "@/utils/authFetch";
import { useState, useRef, useEffect, type ReactNode } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { X, Send, Sparkles, Mic, Paperclip, Share2, Minus, Volume2, VolumeX, Image as ImageIcon, Music2, Clapperboard, FileText, Loader2, Wand2, Menu, Copy, RotateCcw, SquarePen, Lightbulb, Code2, PenLine, Check, Puzzle, Pencil, Square, ThumbsUp, ThumbsDown, GitBranch, ChevronLeft, ChevronRight, ArrowDown, Shuffle, Globe, FolderOpen } from "lucide-react";
import { docKind, docsNote, readDocText, type DocForAurora } from "@/lib/docText";
// Aurora AI: free tier, saved chats and settings (everything else in this file is Primegram X's Aurora as it is)
import { sendChat, NeedSignIn, NeedPlan, saveTurn, getFreeLeft, onFreeLeft, trimChat, branchChat, rateAnswer, CONTEXT_MAX } from "@/app/chatApi";
import MediaPicker from "@/app/MediaPicker";
import MediaCard from "./MediaCard";
import { createMedia, useMediaPick, canMake, type MediaKind } from "@/app/media";
import { usePlans, canUse, type PlanId } from "@/app/plans";
import { CreditsBadge, UsageBar } from "@/app/CreditsBar";
import { useSettings } from "@/app/settings";
import PluginsSheet from "@/app/PluginsSheet";
import { PLUGINS, pluginOn } from "@/app/plugins";
import ActionCard, { type ActionState } from "@/app/ActionCard";
import type { PendingAction } from "@/app/connectors";
import ModelPicker, { ModelStrip } from "@/app/ModelPicker";
import { useModel, setModel, modelInfo } from "@/app/models";
import { magicOn, useMagic, setMagic, SILLY_PROMPT, sillyOpener, shareSilly } from "@/lib/magicMode";
import AuroraAura from "./AuroraAura";
import AuroraDock from "./AuroraDock";
import { setWakeEnabled, wakeEnabled } from "./AuroraWake";
import { Capacitor } from "@capacitor/core";
import { askBatteryOnce } from "@/lib/bargeIn";
import { listen, speakAurora, stopSpeaking, canListen, type Listener } from "@/lib/auroraSpeech";
import { ImageCard, SongCard } from "./AuroraCreations";
import type { SongSpec } from "@/features/aurora/songComposer";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { useNavigate } from "react-router-dom";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { CodeSiblings, codeBlocks, MarkdownPre, COMPOSE_EVENT } from "./CodeBucket";
import { canForge, extractModules, stripModules } from "@/lib/auroraForge";
import ForgeCard from "@/forge/ForgeCard";


const CHAT_URL = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/prime-ai-chat`;

/** Aurora AI 3.8: a document's text, read on the device (text), so Aurora can read it */
type Attachment = { kind: "image" | "video" | "audio" | "file"; url: string; name: string; dataUrl?: string; text?: string; truncated?: boolean; pages?: number };
/** Aurora AI 3.8: the Project this chat belongs to, with its instructions and knowledge files (like Claude's Projects) */
export type ChatProject = { id: string; name: string; instructions: string; files: DocForAurora[] };
/** A web page an answer used (Aurora AI 3.8: shown under the answer as numbered sources) */
type Source = { title: string; url: string };
type Creation = { kind: "image"; prompt: string; seed: number } | { kind: "song"; spec: SongSpec }
  /** Create image, Create video, Create music with an outside model: the job on the server (aurora-ai-create) */
  | { kind: "media"; job: string; media: MediaKind; model: string; name: string; maker: string };
export type Msg = { role: "user" | "assistant"; content: string; attachments?: Attachment[]; creation?: Creation; model?: string; plugins?: string[];
  /** Aurora AI connectors: the apps this answer read, and an action waiting for the person's OK */
  apps?: string[]; action?: PendingAction; actionState?: ActionState; actionNote?: string;
  /** Aurora AI: Maximus Code's routing (Maximus Engine LTE500): the part of the job, the model that answered, the planner */
  route?: { label: string; model: string; planner: string | null };
  /** Aurora AI: kept in the saved chat (so an edit or a regenerate knows what to replace) */
  saved?: boolean;
  /** Aurora AI: earlier answers to the same question after a regenerate, and which one is shown */
  alts?: string[]; alt?: number;
  /** Aurora AI: Good (1) or Bad (-1), as the person rated this answer */
  rating?: 1 | -1;
  /** Aurora AI: the answer was stopped before it finished */
  stopped?: boolean;
  /** Aurora AI 3.8: the web pages Aurora was given for this answer */
  sources?: Source[] };
/** Aurora AI: what to resend after an edit, a regenerate or "Try another model" */
type SendOpts = { history?: Msg[]; attachments?: Attachment[]; model?: string; alts?: string[] };
type Mode = "chat" | MediaKind;

const IMAGE_INTENT = /\b(?:create|generate|draw|make|paint|design|imagine)\s+(?:me\s+)?(?:an?\s+|some\s+)?(?:image|picture|photo|artwork|art|illustration|logo|wallpaper|poster|cover)\b\s*(?:of|for|showing|with|about)?\s*(.*)/i;
const VIDEO_INTENT = /\b(?:create|generate|make|produce|render|animate)\s+(?:me\s+)?(?:an?\s+|some\s+)?(?:\w+\s+)?(?:video|clip|animation|movie|film|reel)\b\s*(?:of|for|showing|with|about)?\s*(.*)/i;
const SONG_INTENT = /\b(?:create|write|make|compose|produce|generate)\s+(?:me\s+)?(?:an?\s+)?(?:\w+\s+)?(?:song|beat|track|tune|jingle)\b\s*(?:about|on|for|called|named|with)?\s*(.*)/i;


const toDataUrl = (file: File, max = 1280) => new Promise<string>((resolve, reject) => {
  const img = new Image();
  const src = URL.createObjectURL(file);
  img.onload = () => {
    const k = Math.min(1, max / Math.max(img.width, img.height));
    const c = document.createElement("canvas");
    c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    URL.revokeObjectURL(src);
    resolve(c.toDataURL("image/jpeg", 0.8));
  };
  img.onerror = () => reject(new Error("Couldn't read that image"));
  img.src = src;
});

/** What the model receives: images as vision parts, other media as named references. */
const apiMessage = (m: Msg) => {
  if (!m.attachments?.length) return { role: m.role, content: m.content };
  const parts: Array<Record<string, unknown>> = [];
  // documents travel as text in the system note (see contextNote); here they are only named
  const notes = m.attachments.filter(a => !a.dataUrl).map(a => a.text !== undefined ? `[Attached document: ${a.name}]` : `[Attached ${a.kind}: ${a.name} — ${a.url}]`).join(" ");
  const text = `${m.content} ${notes}`.trim() || "What is this?";
  if (!m.attachments.some((a) => a.dataUrl)) return { role: m.role, content: text };
  parts.push({ type: "text", text });
  for (const a of m.attachments) if (a.dataUrl) parts.push({ type: "image_url", image_url: { url: a.dataUrl } });
  return { role: m.role, content: parts };
};

/**
 * Aurora AI 3.8: what Aurora reads besides the conversation: the Project's instructions and files, and the documents
 * attached in this chat (newest first), in one note of at most CONTEXT_MAX characters.
 */
export function contextNote(project: ChatProject | undefined, history: Msg[]): string {
  const docs = history.flatMap((m) => (m.attachments ?? []).filter((a) => a.text !== undefined).map((a) => ({ name: a.name, text: a.text!, truncated: a.truncated }))).reverse();
  const head = project ? [`This chat is in the person's project "${project.name}".`, project.instructions.trim() ? `The project's instructions (follow them):\n${project.instructions.trim().slice(0, 8000)}` : ""].filter(Boolean).join("\n") : "";
  const docPart = docsNote(docs, "Documents the person attached in this chat", Math.min(CONTEXT_MAX - head.length, project?.files.length ? 45_000 : CONTEXT_MAX - head.length));
  const filePart = project ? docsNote(project.files, "The project's knowledge files", CONTEXT_MAX - head.length - docPart.length - 100) : "";
  return [head, docPart, filePart].filter(Boolean).join("\n\n");
}

const COMMAND_REGISTRY: Record<string, string> = {
  music: "/",
  sports: "/sports",
  movies: "/movies",
  reels: "/reels",
  profile: "/profile",
  messages: "/messages",
  wallet: "/wallet",
  settings: "/settings",
  search: "/search",
  create: "/create",
  home: "/",
};

type AiProps = {
  open: boolean; onClose: () => void; onOpen?: () => void;
  /** opens Settings at All models, from the model picker */
  onAllModels?: () => void;
  /** Aurora AI: the chat being shown, its saved messages, and what to do around it */
  chatId?: string; initial?: Msg[]; guest?: boolean;
  onSaved?: (id: string, title: string) => void; onMenu?: () => void; onNeedSignIn?: (why: string) => void;
  onNeedPlan?: (why: string, needs?: PlanId) => void;
  /** Aurora AI: start a new chat (the chat is the app's home, so there is no close button) */
  onNew?: () => void; firstName?: string;
  /** Aurora AI: open a new chat that starts with these messages (Branch on an answer) */
  onBranch?: (id: string, messages: Msg[]) => void;
  /** Aurora AI 3.8: the chat's Project, and what to do when its name is tapped */
  project?: ChatProject; onOpenProject?: () => void;
};
/** Code in replies goes in a bucket with Copy, Download and Preview; wide tables scroll sideways. */
const MD = { pre: MarkdownPre, table: ({ node: _node, ...p }: JSX.IntrinsicElements["table"] & { node?: unknown }) => <div className="-mx-1 overflow-x-auto"><table {...p} /></div> };
const GFM = [remarkGfm];
/** Aurora AI 3.8: documents Aurora reads (audio stays a link) */
const DOC_ACCEPT = "audio/*,application/pdf,text/*,.pdf,.docx,.xlsx,.pptx,.txt,.md,.csv,.tsv,.json,.xml,.yaml,.yml,.html,.css,.js,.jsx,.ts,.tsx,.py,.java,.kt,.go,.rs,.php,.rb,.c,.cpp,.cs,.sql,.sh,.dart,.swift,.log";
const hostOf = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return ""; } };
/** How many of these messages are in the saved chat. */
const savedCount = (list: Msg[]) => list.filter((m) => m.saved).length;
/** One small button under a message. */
const Act = ({ label, onClick, children, on = false, disabled = false }: { label: string; onClick: () => void; children: ReactNode; on?: boolean; disabled?: boolean }) => (
  <button onClick={onClick} disabled={disabled} aria-label={label} title={label} aria-pressed={on || undefined}
    className={`flex h-7 w-7 items-center justify-center rounded-full transition disabled:opacity-30 ${on ? "bg-white/15 text-white" : "text-white/50 hover:bg-white/10 hover:text-white active:bg-white/15"}`}>{children}</button>
);

const PrimeAIChat = ({ open, onClose, onOpen, onAllModels, chatId, initial, guest = false, onSaved, onMenu, onNeedSignIn, onNeedPlan, onNew, firstName, onBranch, project, onOpenProject }: AiProps) => {
  // Aurora AI 3.8: look every question up on the web (otherwise only questions about news, prices, scores and the like)
  const [webOn, setWebOn] = useState(() => { try { return localStorage.getItem("aurora_ai_web") === "on"; } catch { return false; } });
  const flipWeb = () => setWebOn((v) => { try { localStorage.setItem("aurora_ai_web", v ? "off" : "on"); } catch { /* private browsing */ } return !v; });
  const [messages, setMessages] = useState<Msg[]>(initial ?? []);
  const settings = useSettings();
  const [freeLeft, setFreeLeftState] = useState(getFreeLeft);
  useEffect(() => onFreeLeft(setFreeLeftState), []);
  const needSignIn = (why: string) => { if (onNeedSignIn) onNeedSignIn(why); else toast(why); };
  const needPlan = (why: string, needs?: PlanId) => { if (onNeedPlan) onNeedPlan(why, needs); else toast(why); };
  const plans = usePlans();
  const [input, setInput] = useState("");
  const inputRef = useRef<HTMLTextAreaElement>(null);
  // "Ask Aurora about it" on edited code puts it in the message box
  useEffect(() => {
    const put = (e: Event) => { const t = (e as CustomEvent<string>).detail; if (typeof t === "string") { setInput(t); setTimeout(() => inputRef.current?.focus(), 50); } };
    window.addEventListener(COMPOSE_EVENT, put); return () => window.removeEventListener(COMPOSE_EVENT, put);
  }, []);
  // the message box grows with what's typed, up to about 7 lines
  useEffect(() => { const el = inputRef.current; if (!el) return; el.style.height = "auto"; el.style.height = `${Math.min(el.scrollHeight, 160)}px`; }, [input]);
  const [pending, setPending] = useState<Attachment[]>([]);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const docRef = useRef<HTMLInputElement>(null);
  const [mode, setMode] = useState<Mode>("chat");
  const imagePick = useMediaPick("image", guest); const videoPick = useMediaPick("video", guest); const musicPick = useMediaPick("music", guest);
  const [plugSheet, setPlugSheet] = useState(false);
  const [tools, setTools] = useState(false); // the 📎 menu: attachments, modes, Voice mode, Hey Aurora
  const model = useModel(); // Aurora AI: the chosen model
  // Aurora AI: a model the plan doesn't include (e.g. after a plan ends) goes back to Aurora Auto
  useEffect(() => { if ((guest || plans.mine) && !canUse(model, plans, guest)) setModel("aether"); }, [guest, plans, model]);
  const [minimized, setMinimized] = useState(false);
  useEffect(() => { if (!open) setMinimized(false); }, [open]);
  const [wake, setWake] = useState(wakeEnabled);
  const openVoiceMode = () => { if (guest) { needSignIn("Sign in to talk to Aurora in Voice mode."); return; } stopSpeaking(); onClose(); setTimeout(() => window.dispatchEvent(new Event("aurora:voice")), 150); };
  const flipWake = async () => {
    if (guest) { needSignIn("Sign in to use “Hey Aurora”."); return; }
    const v = !wake;
    if (v) { try { if (!Capacitor.isNativePlatform()) { const s = await navigator.mediaDevices.getUserMedia({ audio: true }); s.getTracks().forEach(t => t.stop()); } } catch { toast.error("Allow the microphone to use Hey Aurora"); return; } toast.success("Say “Hey Aurora” while Primegram is open"); }
    setWake(v); setWakeEnabled(v);
    if (v && Capacitor.getPlatform() === "android") {
      // "Hey Aurora" from another app needs permission to display over other apps
      try {
        const { AuroraDevice } = await import("@/services/AuroraDevice");
        const o = await AuroraDevice.overlayStatus();
        if (!o.granted) { toast("Allow “Display over other apps” so Aurora can open when you say Hey Aurora"); await AuroraDevice.overlaySettings(); }
      } catch { /* older app */ }
      void askBatteryOnce();
    }
  };
  const [loading, setLoading] = useState(false);
  const [listening, setListening] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [voiceIntensity, setVoiceIntensity] = useState(0);
  const bottomRef = useRef<HTMLDivElement>(null);
  const recognitionRef = useRef<any>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const animFrameRef = useRef<number>();
  const navigate = useNavigate();

  // Aurora AI: follow the answer only while the person is at the bottom; a button takes them back down
  const scrollRef = useRef<HTMLDivElement>(null);
  const atBottom = useRef(true);
  const [awayFromBottom, setAwayFromBottom] = useState(false);
  const onScroll = () => {
    const el = scrollRef.current; if (!el) return;
    const far = el.scrollHeight - el.scrollTop - el.clientHeight > 160;
    atBottom.current = !far; setAwayFromBottom(far);
  };
  const toBottom = () => { atBottom.current = true; bottomRef.current?.scrollIntoView({ behavior: "smooth" }); };
  useEffect(() => {
    if (atBottom.current) bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  // Global 'P' key listener to trigger Aurora
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === "p" || e.key === "P") {
        const tag = (e.target as HTMLElement)?.tagName;
        if (tag === "INPUT" || tag === "TEXTAREA" || (e.target as HTMLElement)?.isContentEditable) return;
        e.preventDefault();
        if (!open) {
          // Chat is closed, open it first
          onOpen?.();
          setTimeout(() => toggleVoiceInput(), 500);
        } else {
          // Chat is open, trigger voice input directly
          toggleVoiceInput();
        }
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [open, listening]);

  const startAudioAnalysis = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const audioCtx = new AudioContext();
      const source = audioCtx.createMediaStreamSource(stream);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      analyserRef.current = analyser;
      const dataArray = new Uint8Array(analyser.frequencyBinCount);
      const tick = () => {
        analyser.getByteFrequencyData(dataArray);
        const avg = dataArray.reduce((a, b) => a + b, 0) / dataArray.length;
        setVoiceIntensity(avg / 255);
        animFrameRef.current = requestAnimationFrame(tick);
      };
      tick();
    } catch {}
  };

  const stopAudioAnalysis = () => {
    if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
    setVoiceIntensity(0);
  };

  const checkForCommands = (text: string) => {
    const lower = text.toLowerCase();
    for (const [keyword, path] of Object.entries(settings.primegram ? COMMAND_REGISTRY : {})) {
      if (lower.includes(`navigate to ${keyword}`) || lower.includes(`opening ${keyword}`) || lower.includes(`going to ${keyword}`)) {
        setTimeout(() => { onClose(); navigate(path); }, 1500);
        return true;
      }
    }
    return false;
  };

  const [voiceOn, setVoiceOn] = useState(() => { try { return localStorage.getItem("aurora_voice") === "1"; } catch { return false; } });
  const toggleVoiceOut = () => { const v = !voiceOn; setVoiceOn(v); try { localStorage.setItem("aurora_voice", v ? "1" : "0"); } catch { /* ignore */ } if (!v) { stopSpeaking(); setSpeaking(false); } };
  const magic = useMagic();
  const toggleMagic = () => {
    const on = !magic; setMagic(on);
    if (on) { const q = sillyOpener(); setMessages((prev) => [...prev, { role: "assistant", content: q }]); askedByVoice.current = true; speak(q); }
    else toast.success("Magic mode off");
  };
  const shareLast = async () => {
    const last = [...messages].reverse().find((m) => m.role === "assistant"); if (!last) return;
    const r = await shareSilly(last.content); toast[r === "failed" ? "error" : "success"](r === "shared" ? "Shared!" : r === "copied" ? "Copied. Paste it anywhere!" : "Couldn't share that");
  };
  const [forgeOk, setForgeOk] = useState(false);
  useEffect(() => { void canForge().then(setForgeOk).catch(() => setForgeOk(false)); }, []);
  const askedByVoice = useRef(false); // typed chats stay silent; spoken questions get spoken answers
  const speak = (text: string) => {
    if (!voiceOn && !askedByVoice.current) return;
    void speakAurora(text, () => setSpeaking(true)).catch(() => undefined).finally(() => setSpeaking(false));
  };
  const listenRef = useRef<Listener | null>(null);

  const toggleVoiceInput = () => {
    if (listening) { listenRef.current?.stop(); setListening(false); stopAudioAnalysis(); return; }
    if (!canListen()) { toast.error("Voice input isn't supported here"); return; }
    stopSpeaking();
    setListening(true);
    if (!Capacitor.isNativePlatform()) startAudioAnalysis();
    void listen({
      onPartial: (t) => setInput(t),
      onFinal: (t) => { askedByVoice.current = true; setInput(t); setListening(false); stopAudioAnalysis(); setTimeout(() => sendRef.current?.(t), 150); },
      onError: (e) => { if (e === "not-allowed" || e === "service-not-allowed") toast.error("Allow microphone access for Primegram"); },
      onEnd: () => { setListening(false); stopAudioAnalysis(); },
    }).then((l) => { listenRef.current = l; });
  };

  const attach = async (files: FileList | null) => {
    if (!files?.length) return;
    if (guest) { needSignIn("Sign in to send photos and files to Aurora."); if (fileRef.current) fileRef.current.value = ""; if (docRef.current) docRef.current.value = ""; return; }
    setUploading(true);
    try {
      const { data: auth } = await supabase.auth.getUser();
      const uid = auth.user?.id;
      const next: Attachment[] = [];
      for (const f of Array.from(files).slice(0, 4)) {
        if (f.size > 50 * 1024 * 1024) { toast.error(`${f.name} is over 50 MB`); continue; }
        const kind: Attachment["kind"] = f.type.startsWith("image/") ? "image" : f.type.startsWith("video/") ? "video" : f.type.startsWith("audio/") ? "audio" : "file";
        // Aurora AI 3.8: documents are read here on the device, and Aurora gets their text (the file isn't uploaded)
        if (kind === "file" && docKind(f.name, f.type)) {
          try {
            const d = await readDocText(f);
            if (!d.text.trim()) { toast.error(`${f.name} has no text Aurora can read.`); continue; }
            next.push({ kind, url: URL.createObjectURL(f), name: f.name, text: d.text, truncated: d.truncated, pages: d.pages });
            if (d.truncated) toast(`${f.name} is long, so Aurora reads its first ${Math.round(d.text.length / 1000)}k characters.`);
          } catch (e) { toast.error(e instanceof Error ? e.message : `Couldn't read ${f.name}`); }
          continue;
        }
        let url = URL.createObjectURL(f);
        if (uid) {
          const path = `${uid}/ai/${Date.now()}_${f.name.replace(/[^a-zA-Z0-9._-]/g, "_")}`;
          const { error } = await mediaStorage.upload(path, f, { contentType: f.type || undefined });
          if (!error) url = mediaStorage.getPublicUrl(path).data.publicUrl;
        }
        next.push({ kind, url, name: f.name, dataUrl: kind === "image" ? await toDataUrl(f) : undefined });
      }
      setPending(p => [...p, ...next].slice(0, 4));
    } catch (e: any) { toast.error(e.message || "Couldn't attach file"); }
    finally { setUploading(false); if (fileRef.current) fileRef.current.value = ""; if (docRef.current) docRef.current.value = ""; }
  };

  // one-shot requests (song lyrics, image prompts) skip web search and chat persona: faster and cleaner


  /** Image, video and music requests, from the mode chips or natural phrases. Returns true when handled. */
  const create = async (text: string, base: Msg[] = messages): Promise<boolean> => {
    const im = IMAGE_INTENT.exec(text); const vm = VIDEO_INTENT.exec(text); const sm = SONG_INTENT.exec(text);
    const kind: Mode = mode !== "chat" ? mode : vm ? "video" : sm && !im ? "music" : im ? "image" : "chat";
    if (kind === "chat") return false;
    const word = kind === "image" ? "images" : kind === "video" ? "videos" : "music";
    if (guest) { needSignIn(`Sign in to have Aurora create ${word}.`); return true; }
    const pick = kind === "image" ? imagePick : kind === "video" ? videoPick : musicPick;
    if (!pick) { toast.error(`No ${kind} models are ready yet. Please try again in a moment.`); return true; }
    if (!canMake(pick, guest)) { needPlan(`${pick.name} comes with Aurora AI ${pick.min_plan === "pro" ? "Pro" : pick.min_plan === "lite" ? "Lite" : pick.min_plan} and up.`, pick.min_plan); return true; }
    const found = mode !== "chat" ? text : (kind === "image" ? im?.[1] : kind === "video" ? vm?.[1] : sm?.[1]) || text;
    const subject = found.trim() || text;
    setMessages([...base, { role: "user", content: text }]);
    if (base === messages) setInput("");
    setLoading(true);
    try {
      const job = await createMedia(pick.id, subject);
      const done = kind === "image" ? "Making your picture ✨" : kind === "video" ? "Making your video 🎬" : "Making your music 🎶";
      setMessages(prev => [...prev, { role: "assistant", content: done, creation: { kind: "media", job: job.id, media: kind, model: pick.id, name: pick.name, maker: pick.maker } }]);
    } catch (e: any) {
      setMessages(base); setInput(text);
      if (e instanceof NeedPlan) needPlan(e.message, e.needs);
      else if (e instanceof NeedSignIn) needSignIn(e.message);
      else toast.error(e.message || "Couldn't create that");
    }
    finally { setLoading(false); }
    return true;
  };

  const shareReply = async (text: string) => {
    try {
      if (navigator.share) await navigator.share({ text });
      else { await navigator.clipboard.writeText(text); toast.success("Copied to clipboard"); }
    } catch { /* cancelled */ }
  };

  const sendRef = useRef<((t?: string) => void) | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  /** Saved-chat writes run one after another, so a trim never lands after the save it was meant to come before. */
  const saveQueue = useRef<Promise<unknown>>(Promise.resolve());
  const queueSave = (job: () => Promise<unknown>) => { saveQueue.current = saveQueue.current.then(job, job).catch(() => undefined); return saveQueue.current; };
  const saving = () => !guest && !!chatId && settings.saveChats;
  /** Aurora AI: stop the answer that is coming in; what came so far stays. */
  const stop = () => { abortRef.current?.abort(); stopSpeaking(); };

  /**
   * Sends a question. Aurora AI: with opts.history it resends in place of what came after (edit, regenerate, try another
   * model): the chat is cut back to that history first, and so is the saved chat. Credits are taken as for any message.
   */
  const send = async (override?: string, opts: SendOpts = {}) => {
    const text = (override ?? input).trim();
    if (override === undefined) askedByVoice.current = false;
    const resend = !!opts.history;
    const atts = opts.attachments ?? (resend ? undefined : pending.length ? pending : undefined);
    if ((!text && !atts?.length) || loading) return;
    const base = opts.history ?? messages;
    const lower = text.toLowerCase();

    if (!atts?.length && await create(text, base)) return;
    if (!resend) {
      // Check for Aurora commands
      const isAurora = lower.includes("aurora");
      for (const [keyword, path] of Object.entries(settings.primegram ? COMMAND_REGISTRY : {})) {
        if ((isAurora && lower.includes(keyword)) || lower.includes(`open ${keyword}`) || lower.includes(`go to ${keyword}`) || lower === keyword) {
          onClose();
          navigate(path);
          toast.success(`Opening ${keyword}...`);
          setInput("");
          return;
        }
      }
      if (isAurora && lower.includes("play music")) {
        onClose();
        toast.success("Opening Music Hub...");
        setInput("");
        return;
      }
    }

    const userMsg: Msg = { role: "user", content: text, attachments: atts };
    if (!resend) { setInput(""); setPending([]); }
    setMessages([...base, userMsg]);
    atBottom.current = true;
    setLoading(true);
    let assistantSoFar = "";
    const usedModel = opts.model ?? model;
    const modelName = modelInfo(usedModel).name;
    const ctrl = new AbortController(); abortRef.current = ctrl;
    const at = base.length; // where the question sits; the answer comes right after it
    let stopped = false;

    try {
      const context = guest ? "" : contextNote(project, [...base, userMsg]);
      const resp = await sendChat([...(magicOn() ? [{ role: "system", content: SILLY_PROMPT }] : []), ...[...base, userMsg].slice(-20).map(apiMessage)],
        { ...(opts.model ? { model: opts.model } : {}), ...(context ? { context } : {}), ...(webOn && !guest ? { web: true } : {}) }, ctrl.signal);
      if (!resp.ok) { const e = await resp.json().catch(() => ({})); throw new Error(e.error || `Error ${resp.status}`); }
      const usedPlugins = (resp as Response & { auroraPlugins?: string[] }).auroraPlugins ?? [];
      const reader = resp.body?.getReader();
      if (!reader) throw new Error("No stream");
      const decoder = new TextDecoder();
      let buf = "", apps: string[] = [], action: PendingAction | null = null, route: Msg["route"] | null = null, sources: Source[] = [];
      const answer = (final: string): Msg => ({ role: "assistant", content: final, model: modelName, ...(usedPlugins.length ? { plugins: usedPlugins } : {}), ...(apps.length ? { apps } : {}), ...(route ? { route } : {}), ...(sources.length ? { sources } : {}),
        ...(opts.alts ? { alts: [...opts.alts, final], alt: opts.alts.length } : {}) });
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buf += decoder.decode(value, { stream: true });
          let nl: number;
          while ((nl = buf.indexOf("\n")) !== -1) {
            let line = buf.slice(0, nl); buf = buf.slice(nl + 1);
            if (line.endsWith("\r")) line = line.slice(0, -1);
            if (!line.startsWith("data: ")) continue;
            const json = line.slice(6).trim();
            if (json === "[DONE]") break;
            try {
              const parsed = JSON.parse(json);
              if (Array.isArray(parsed.connectors?.used)) apps = parsed.connectors.used.map(String);
              if (parsed.action?.id) action = parsed.action as PendingAction;
              if (Array.isArray(parsed.sources)) sources = (parsed.sources as Source[]).filter((x) => typeof x?.url === "string" && /^https?:\/\//.test(x.url)).slice(0, 8).map((x) => ({ title: String(x.title ?? x.url).slice(0, 120), url: x.url }));
              if (parsed.maximus?.model) route = { label: String(parsed.maximus.label ?? ""), model: String(parsed.maximus.model), planner: parsed.maximus.planner ? String(parsed.maximus.planner) : null };
              const content = parsed.choices?.[0]?.delta?.content;
              if (content) {
                assistantSoFar += content;
                const final = assistantSoFar;
                setMessages(prev => {
                  const last = prev[prev.length - 1];
                  if (last?.role === "assistant" && prev.length === at + 2) return prev.map((m, i) => (i === prev.length - 1 ? { ...m, ...answer(final) } : m));
                  return [...prev, answer(final)];
                });
              }
            } catch {}
          }
        }
      } catch (e) {
        if (!ctrl.signal.aborted) throw e;
        stopped = true;
        void reader.cancel().catch(() => undefined);
      }
      if (action) {
        const a = action;
        setMessages(prev => prev.map((m, i) => (i === prev.length - 1 && m.role === "assistant" ? { ...m, action: a, actionState: "waiting" } : m)));
      }
      if (stopped) setMessages(prev => prev.map((m, i) => (i === at + 1 && m.role === "assistant" ? { ...m, stopped: true } : m)));
      if (assistantSoFar) {
        if (saving()) {
          const id = chatId!, keep = savedCount(base), photo = !!userMsg.attachments?.some((a) => a.kind === "image");
          void queueSave(async () => {
            if (resend) await trimChat(id, keep);
            const docNames = (userMsg.attachments ?? []).filter((a) => a.text !== undefined).map((a) => a.name);
            const title = await saveTurn(id, docNames.length ? `${text}${text ? "\n\n" : ""}📎 ${docNames.join(", ")}` : text, stripModules(assistantSoFar), photo);
            if (!title) return;
            setMessages(prev => prev.map((m, i) => ((i === at && m.role === "user") || (i === at + 1 && m.role === "assistant") ? { ...m, saved: true } : m)));
            onSaved?.(id, title);
          });
        }
        void noteTurn(text);
        if (!stopped) { speak(stripModules(assistantSoFar)); checkForCommands(stripModules(assistantSoFar)); }
      } else if (stopped) { setMessages(base); if (!resend) setInput(text); }
    } catch (e: any) {
      if (ctrl.signal.aborted) { setMessages(base); if (!resend) setInput(text); }
      else if (e instanceof NeedSignIn) needSignIn(e.message);
      else if (e instanceof NeedPlan) { setMessages(prev => prev[prev.length - 1] === userMsg ? prev.slice(0, -1) : prev); if (!resend) setInput(text); needPlan(e.message, e.needs); }
      else toast.error(e.message || "AI error");
    }
    finally { if (abortRef.current === ctrl) abortRef.current = null; setLoading(false); }
  };
  /** Aurora AI: the question an answer replies to (the closest one before it), or -1. */
  const questionOf = (i: number) => { for (let j = i - 1; j >= 0; j--) if (messages[j].role === "user") return j; return -1; };
  /** Aurora AI: ask again for the answer at i, with the same or another model. Later messages make way for it. */
  const regenerate = (i: number, other?: string) => {
    if (loading) return;
    const j = questionOf(i); if (j < 0) return;
    const after = messages.length - 1 - i;
    if (after > 0 && !window.confirm(`Ask again here? The ${after} message${after === 1 ? "" : "s"} after this answer will be removed.`)) return;
    stopSpeaking(); askedByVoice.current = false;
    const a = messages[i];
    void send(messages[j].content, { history: messages.slice(0, j), attachments: messages[j].attachments, model: other, alts: a.alts ?? [a.content] });
  };
  /** Aurora AI: show another version of the last answer; the saved chat keeps the one shown. */
  const showVersion = (i: number, step: number) => {
    const a = messages[i]; if (!a.alts || loading) return;
    const k = Math.min(a.alts.length - 1, Math.max(0, (a.alt ?? a.alts.length - 1) + step));
    const content = a.alts[k];
    setMessages(prev => prev.map((m, n) => (n === i ? { ...m, alt: k, content } : m)));
    const j = questionOf(i);
    if (j >= 0 && a.saved && messages[j].saved && saving()) {
      const id = chatId!, keep = savedCount(messages.slice(0, j)), q = messages[j];
      void queueSave(async () => { if (await trimChat(id, keep)) await saveTurn(id, q.content, stripModules(content), !!q.attachments?.some((x) => x.kind === "image")); });
    }
  };
  /** Aurora AI: edit a question you sent and ask again from there. */
  const [editing, setEditing] = useState<number | null>(null);
  const [draft, setDraft] = useState("");
  const startEdit = (j: number) => { if (loading) return; setEditing(j); setDraft(messages[j].content); };
  const sendEdit = () => {
    const j = editing; if (j === null) return;
    const t = draft.trim(); if (!t && !messages[j].attachments?.length) return;
    const after = messages.length - 1 - j;
    if (after > 1 && !window.confirm(`Send the edit? The ${after} messages after this question will be replaced.`)) return;
    setEditing(null); stopSpeaking(); askedByVoice.current = false;
    void send(t, { history: messages.slice(0, j), attachments: messages[j].attachments });
  };
  /** Aurora AI: start a new chat from this answer. */
  const branch = async (i: number) => {
    if (!onBranch || loading) return;
    const id = crypto.randomUUID();
    const head = messages.slice(0, i + 1).map(({ alts: _a, alt: _b, action: _c, actionState: _d, actionNote: _e, stopped: _f, ...m }) => m);
    if (saving() && messages[i].saved) {
      const title = await queueSave(() => branchChat(chatId!, id, savedCount(head))) as string | null;
      if (!title) { toast.error("Couldn't start a branch. Please try again."); return; }
      onBranch(id, head); onSaved?.(id, title); toast.success("New chat started from here");
    } else {
      onBranch(id, head.map((m) => ({ ...m, saved: false })));
      toast.success(guest ? "New chat started from here" : "New chat started from here. It's saved from your next message.");
    }
  };
  /** Aurora AI: Good or Bad on an answer. */
  const rate = async (i: number, rating: 1 | -1) => {
    if (guest) { needSignIn("Sign in to rate Aurora's answers."); return; }
    const a = messages[i]; if (a.rating === rating) return;
    setMessages(prev => prev.map((m, n) => (n === i ? { ...m, rating } : m)));
    const j = questionOf(i);
    const ok = await rateAnswer({ chat: chatId, model: a.model, rating, question: j >= 0 ? messages[j].content : "", answer: stripModules(a.content) });
    if (ok) toast.success(rating === 1 ? "Thanks! Glad that helped." : "Thanks. This helps Aurora get better.");
    else { setMessages(prev => prev.map((m, n) => (n === i ? { ...m, rating: a.rating } : m))); toast.error("Couldn't send that. Please try again."); }
  };
  /** Aurora AI: read one answer aloud (tap again to stop). */
  const [reading, setReading] = useState<number | null>(null);
  const readAloud = (i: number) => {
    if (reading === i) { stopSpeaking(); setReading(null); return; }
    stopSpeaking(); setReading(i);
    void speakAurora(stripModules(messages[i].content), () => setSpeaking(true)).catch(() => toast.error("Couldn't read that aloud")).finally(() => { setSpeaking(false); setReading((r) => (r === i ? null : r)); });
  };
  const copyText = async (t: string) => { try { await navigator.clipboard.writeText(stripModules(t)); toast.success("Copied"); } catch { toast.error("Couldn't copy"); } };
  // Esc stops an answer that is coming in
  useEffect(() => {
    if (!loading) return;
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") stop(); };
    window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k);
  }, [loading]); // eslint-disable-line react-hooks/exhaustive-deps

  sendRef.current = (t) => { void send(t); };
  const aState = listening ? "listening" : speaking ? "speaking" : loading ? "thinking" : "idle";
  const chips: { m: Mode; label: string; icon: typeof ImageIcon }[] = [{ m: "chat", label: "Chat", icon: Sparkles }, { m: "image", label: "Create image", icon: ImageIcon }, { m: "video", label: "Create video", icon: Clapperboard }, { m: "music", label: "Create music", icon: Music2 }];
  if (open && minimized) return <AuroraDock onRestore={() => setMinimized(false)} state={aState} level={voiceIntensity} />;
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0, y: 60 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 60 }}
          transition={{ type: "spring", stiffness: 380, damping: 32 }}
          className="fixed inset-0 z-[60] flex flex-col overflow-hidden bg-[#07061a] text-white"
        >
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(124,58,237,0.35),transparent_60%),radial-gradient(ellipse_at_bottom_right,rgba(6,182,212,0.22),transparent_55%)]" />
          <div className="safe-area-top relative z-10 flex items-center gap-1 px-3 pt-3">
            {onMenu && <button onClick={onMenu} aria-label="Chats and settings" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full active:bg-white/10"><Menu className="h-5 w-5" /></button>}
            <div className="flex min-w-0 flex-1 justify-center"><ModelPicker title value={model} onChange={setModel} guest={guest} onNeedSignIn={needSignIn} onNeedPlan={needPlan} onAllModels={onAllModels} /></div>
            {!guest && <CreditsBadge compact onClick={() => needPlan("")} />}
            <button onClick={toggleMagic} aria-label={magic ? "Turn magic mode off" : "Turn magic mode on"} aria-pressed={magic} className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${magic ? "bg-fuchsia-500/70 shadow-[0_0_14px_rgba(217,70,239,.8)]" : "active:bg-white/10"}`}><Wand2 className="h-4 w-4" /></button>
            {magic && <button onClick={() => void shareLast()} aria-label="Share Aurora's last line" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full active:bg-white/10"><Share2 className="h-4 w-4" /></button>}
            <button onClick={toggleVoiceOut} aria-label={voiceOn ? "Mute Aurora's voice" : "Unmute Aurora's voice"} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full active:bg-white/10">{voiceOn ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4 text-white/50" />}</button>
            {onNew ? <button onClick={() => { stopSpeaking(); onNew(); }} aria-label="New chat" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full active:bg-white/10"><SquarePen className="h-5 w-5" /></button>
              : <><button onClick={() => setMinimized(true)} aria-label="Minimize to orb" className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 backdrop-blur"><Minus className="h-4 w-4" /></button>
              <button onClick={() => { stopSpeaking(); onClose(); }} aria-label="Close" className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 backdrop-blur"><X className="h-4 w-4" /></button></>}
          </div>

          {project && <div className="relative z-10 flex justify-center px-3 pt-1"><button onClick={onOpenProject} className="flex max-w-[80%] items-center gap-1.5 rounded-full bg-cyan-400/15 px-3 py-1 text-[11px] font-semibold text-cyan-100" title="This chat is in a project: Aurora reads its instructions and files"><FolderOpen className="h-3.5 w-3.5 shrink-0" /><span className="truncate">{project.name}</span>{project.files.length > 0 && <span className="shrink-0 text-cyan-100/60">· {project.files.length} file{project.files.length === 1 ? "" : "s"}</span>}</button></div>}
          <div ref={scrollRef} onScroll={onScroll} onDragOver={(e) => { if (e.dataTransfer.types.includes("Files")) e.preventDefault(); }} onDrop={(e) => { if (e.dataTransfer.files.length) { e.preventDefault(); void attach(e.dataTransfer.files); } }}
            className="relative z-10 flex flex-1 flex-col overflow-y-auto px-4 pb-2">
            {messages.length === 0 ? (
              <div className="flex flex-1 flex-col justify-center py-4">
                <div className="flex flex-col items-center text-center">
                  <AuroraAura size={104} level={voiceIntensity} state={aState} />
                  <h3 className="mt-2 text-xl font-bold">{listening ? "Listening…" : speaking ? "Speaking…" : loading ? "Creating…" : firstName ? `Hi ${firstName}, how can I help?` : "How can I help you today?"}</h3>
                </div>
                <p className="mb-2 mt-5 text-[11px] font-semibold uppercase tracking-wider text-white/45">Models</p>
                <ModelStrip value={model} onChange={setModel} guest={guest} onNeedSignIn={needSignIn} onNeedPlan={needPlan} />
                <div className="mt-4 grid grid-cols-2 gap-2">
                  {([
                    [PenLine, "Write my CV", "Help me write a CV for my first job"],
                    [Lightbulb, "Explain simply", "Explain how M-Pesa works in simple words"],
                    [ImageIcon, "Create an image", "Create an image of a neon Nairobi skyline"],
                    [Code2, "Write code", "Write a simple to-do list web page"],
                  ] as const).map(([Icon, label, cmd]) => (
                    <button key={label} onClick={() => setInput(cmd)} className="flex flex-col items-start gap-1 rounded-2xl border border-white/10 bg-white/5 p-3 text-left active:scale-[.98]">
                      <Icon className="h-4 w-4 text-cyan-300" /><span className="text-sm font-semibold">{label}</span><span className="line-clamp-2 text-[11px] text-white/50">{cmd}</span>
                    </button>
                  ))}
                </div>
              </div>
            ) : (listening || speaking) ? <p className="sticky top-0 z-10 mx-auto mb-2 rounded-full bg-white/10 px-3 py-1 text-[11px] text-white/80 backdrop-blur">{listening ? "Listening…" : "Speaking…"}</p> : null}
            <div className="space-y-3">
              {messages.map((msg, i) => (
                <div key={i} className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}>
                  <div className={`max-w-[88%] rounded-2xl px-4 py-2.5 text-sm aurora-glass ${msg.role === "user" ? "aurora-glass-user" : ""}`}>
                    {msg.role === "assistant" ? (
                      <div className="prose prose-sm prose-invert max-w-none"><CodeSiblings value={codeBlocks(stripModules(msg.content))}><ReactMarkdown remarkPlugins={GFM} components={MD}>{stripModules(msg.content)}</ReactMarkdown></CodeSiblings></div>
                    ) : editing === i ? (
                      <div className="w-[min(70vw,28rem)]">
                        <textarea value={draft} onChange={(e) => setDraft(e.target.value)} autoFocus rows={Math.min(8, Math.max(2, draft.split("\n").length))} aria-label="Edit your message"
                          onKeyDown={(e) => { if (e.key === "Escape") setEditing(null); else if (e.key === "Enter" && !e.shiftKey && settings.enterToSend) { e.preventDefault(); sendEdit(); } }}
                          className="w-full resize-none rounded-xl border border-white/20 bg-black/20 p-2 text-sm text-white outline-none focus:border-cyan-300/70" />
                        <div className="mt-1.5 flex justify-end gap-2">
                          <button onClick={() => setEditing(null)} className="rounded-full bg-white/10 px-3 py-1 text-xs">Cancel</button>
                          <button onClick={sendEdit} disabled={!draft.trim()} className="rounded-full bg-gradient-to-r from-cyan-400 to-fuchsia-500 px-3 py-1 text-xs font-semibold text-black disabled:opacity-40">Send</button>
                        </div>
                      </div>
                    ) : <span className="whitespace-pre-wrap break-words">{msg.content}</span>}
                    {msg.role === "assistant" && msg.plugins?.length ? <p className="mt-1.5 flex flex-wrap gap-1" aria-label="Plugins used">{msg.plugins.map((n) => <span key={n} className="inline-flex items-center gap-1 rounded-full bg-cyan-400/15 px-2 py-0.5 text-[10px] font-semibold text-cyan-100">{PLUGINS.find((p) => p.name === n)?.emoji ?? "🧩"} {n}</span>)}</p> : null}
                    {msg.role === "assistant" && msg.route ? <p className="mt-1.5 flex flex-wrap gap-1" aria-label="Maximus Engine LTE500 routing"><span className="inline-flex items-center gap-1 rounded-full bg-cyan-400/15 px-2 py-0.5 text-[10px] font-semibold text-cyan-100">⚡ {msg.route.label}: {msg.route.model}</span>{msg.route.planner ? <span className="inline-flex items-center gap-1 rounded-full bg-indigo-400/15 px-2 py-0.5 text-[10px] font-semibold text-indigo-100">🧭 Planned by {msg.route.planner}</span> : null}</p> : null}
                    {msg.role === "assistant" && msg.sources?.length ? (
                      <div className="mt-2 border-t border-white/10 pt-1.5" aria-label="Sources">
                        <p className="mb-1 flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-white/45"><Globe className="h-3 w-3" />Sources</p>
                        <ol className="space-y-0.5 text-[11px]">{msg.sources.map((s, k) => <li key={s.url} className="flex min-w-0 gap-1.5"><span className="shrink-0 text-white/40">{k + 1}.</span><a href={s.url} target="_blank" rel="noopener noreferrer nofollow" className="min-w-0 truncate text-cyan-200 underline decoration-white/20 hover:decoration-cyan-200">{s.title}</a><span className="shrink-0 text-white/35">{hostOf(s.url)}</span></li>)}</ol>
                      </div>
                    ) : null}
                    {msg.role === "assistant" && msg.apps?.length ? <p className="mt-1.5 flex flex-wrap gap-1" aria-label="Apps used">{msg.apps.map((n) => <span key={n} className="inline-flex items-center gap-1 rounded-full bg-fuchsia-400/15 px-2 py-0.5 text-[10px] font-semibold text-fuchsia-100">🔌 {n}</span>)}</p> : null}
                    {msg.role === "assistant" && msg.action && <ActionCard action={msg.action} state={msg.actionState ?? "waiting"} note={msg.actionNote}
                      onState={(st, note) => setMessages(prev => prev.map((m, k) => (k === i ? { ...m, actionState: st, actionNote: note } : m)))} />}
                    {msg.role === "assistant" && forgeOk && extractModules(msg.content).modules.map((m) => <ForgeCard key={m.id + m.code.length} module={m} />)}
                    {msg.creation?.kind === "image" && <ImageCard prompt={msg.creation.prompt} seed={msg.creation.seed} />}
                    {msg.creation?.kind === "song" && <SongCard spec={msg.creation.spec} />}
                    {msg.creation?.kind === "media" && <MediaCard id={msg.creation.job} kind={msg.creation.media} modelName={msg.creation.name} maker={msg.creation.maker} />}
                    {msg.attachments?.map((a, k) => (
                      <div key={k} className="mt-2">
                        {a.kind === "image" ? <img src={a.url} alt={a.name} className="max-h-48 rounded-xl" />
                          : a.kind === "video" ? <video src={a.url} controls preload="none" className="max-h-48 rounded-xl" />
                          : a.kind === "audio" ? <audio src={a.url} controls className="max-w-full" />
                          : a.text !== undefined ? <span className="inline-flex max-w-full items-center gap-1.5 rounded-xl bg-white/10 px-2.5 py-1.5 text-xs"><FileText className="h-3.5 w-3.5 shrink-0 text-cyan-200" /><span className="truncate">{a.name}</span><span className="shrink-0 text-white/45">{a.pages ? `${a.pages} page${a.pages === 1 ? "" : "s"} · ` : ""}{Math.max(1, Math.round(a.text.length / 1000))}k chars</span></span>
                          : <a href={a.url} target="_blank" rel="noreferrer" className="text-xs underline">{a.name}</a>}
                      </div>
                    ))}
                    {msg.role === "assistant" && msg.stopped && <p className="mt-1 text-[10px] italic text-white/40">Stopped</p>}
                    {msg.role === "assistant" && msg.content && !msg.creation && !(loading && i === messages.length - 1) && (
                      <div className="-mb-1 mt-1 flex flex-wrap items-center gap-0.5" aria-label="Answer actions">
                        {msg.alts && msg.alts.length > 1 && i === messages.length - 1 && (
                          <span className="mr-1 flex items-center text-[10px] text-white/50">
                            <Act label="Previous version" disabled={loading || (msg.alt ?? 0) === 0} onClick={() => showVersion(i, -1)}><ChevronLeft className="h-3.5 w-3.5" /></Act>
                            {(msg.alt ?? msg.alts.length - 1) + 1}/{msg.alts.length}
                            <Act label="Next version" disabled={loading || (msg.alt ?? msg.alts.length - 1) >= msg.alts.length - 1} onClick={() => showVersion(i, 1)}><ChevronRight className="h-3.5 w-3.5" /></Act>
                          </span>
                        )}
                        <Act label="Copy" onClick={() => void copyText(msg.content)}><Copy className="h-3.5 w-3.5" /></Act>
                        {questionOf(i) >= 0 && <Act label="Regenerate" disabled={loading} onClick={() => regenerate(i)}><RotateCcw className="h-3.5 w-3.5" /></Act>}
                        {questionOf(i) >= 0 && <ModelPicker value={model} guest={guest} onNeedSignIn={needSignIn} onNeedPlan={needPlan} heading="Ask again with another model"
                          onChange={(id) => { setModel(id); regenerate(i, id); }}
                          trigger={(o) => <Act label="Try another model" disabled={loading} onClick={o}><Shuffle className="h-3.5 w-3.5" /></Act>} />}
                        <Act label={reading === i ? "Stop reading" : "Read aloud"} on={reading === i} onClick={() => readAloud(i)}>{reading === i ? <Square className="h-3 w-3" /> : <Volume2 className="h-3.5 w-3.5" />}</Act>
                        <Act label="Good answer" on={msg.rating === 1} onClick={() => void rate(i, 1)}><ThumbsUp className="h-3.5 w-3.5" /></Act>
                        <Act label="Bad answer" on={msg.rating === -1} onClick={() => void rate(i, -1)}><ThumbsDown className="h-3.5 w-3.5" /></Act>
                        <Act label="Share" onClick={() => void shareReply(stripModules(msg.content))}><Share2 className="h-3.5 w-3.5" /></Act>
                        {onBranch && <Act label="Branch: new chat from here" disabled={loading} onClick={() => void branch(i)}><GitBranch className="h-3.5 w-3.5" /></Act>}
                        {msg.model && <span className="ml-1 text-[10px] font-semibold text-white/35">{msg.model}</span>}
                      </div>
                    )}
                    {msg.role === "user" && editing !== i && (
                      <div className="-mb-1 -mr-2 mt-1 flex justify-end gap-0.5" aria-label="Message actions">
                        <Act label="Copy" onClick={() => void copyText(msg.content)}><Copy className="h-3 w-3" /></Act>
                        {!msg.creation && <Act label="Edit and resend" disabled={loading} onClick={() => startEdit(i)}><Pencil className="h-3 w-3" /></Act>}
                      </div>
                    )}
                  </div>
                </div>
              ))}
              {loading && messages[messages.length - 1]?.role === "user" && (
                <div className="flex justify-start"><div className="aurora-glass flex items-center gap-2 rounded-2xl px-4 py-2.5 text-sm text-white/80"><Loader2 className="h-4 w-4 animate-spin" />{mode !== "chat" ? "Starting…" : "Thinking…"}</div></div>
              )}
              <div ref={bottomRef} />
            </div>
          </div>

          <div className="safe-area-bottom relative z-10 px-3 pb-3 pt-1">
            {awayFromBottom && messages.length > 0 && <button onClick={toBottom} aria-label="Go to the latest message" className="absolute -top-11 left-1/2 flex h-9 w-9 -translate-x-1/2 items-center justify-center rounded-full border border-white/15 bg-[#0d0b24]/90 shadow-lg backdrop-blur"><ArrowDown className="h-4 w-4" /></button>}
            {mode !== "chat" && (() => { const c = chips.find(x => x.m === mode)!; return (
              <div className="mb-2 flex">
                <button onClick={() => setMode("chat")} aria-label={`${c.label}: tap to go back to Chat`} className="flex items-center gap-1.5 rounded-full bg-gradient-to-r from-cyan-400 to-fuchsia-500 px-3 py-1 text-xs font-semibold text-black"><c.icon className="h-3.5 w-3.5" />{c.label}<X className="h-3 w-3" /></button>
              </div>
            ); })()}
            {mode !== "chat" && <MediaPicker kind={mode} guest={guest} onNeedSignIn={needSignIn} onNeedPlan={needPlan} />}
            {pending.length > 0 && (
              <div className="mb-2 flex gap-2 overflow-x-auto">
                {pending.map((a, k) => (
                  <div key={k} className="relative shrink-0 rounded-xl bg-white/10 px-2 py-1 text-[10px]">
                    {a.kind === "image" ? <img src={a.url} alt="" className="h-12 w-12 rounded-lg object-cover" /> : a.text !== undefined ? <span className="flex items-center gap-1"><FileText className="h-3 w-3 text-cyan-200" />{a.name.slice(0, 18)}</span> : `${a.kind}: ${a.name.slice(0, 14)}`}
                    <button onClick={() => setPending(p => p.filter((_, i) => i !== k))} aria-label="Remove attachment" className="absolute -right-1 -top-1 rounded-full bg-black/70 p-0.5"><X className="h-3 w-3" /></button>
                  </div>
                ))}
              </div>
            )}
            {/* photo/video only, so the Android app shows its own gallery instead of the system Files browser */}
            <input ref={fileRef} type="file" multiple accept="image/*,video/*" hidden onChange={e => void attach(e.target.files)} />
            <input ref={docRef} type="file" multiple accept={DOC_ACCEPT} hidden onChange={e => void attach(e.target.files)} />
            <div className="aurora-glass flex items-end gap-2 rounded-[1.75rem] p-1.5">
              <div className="relative shrink-0">
                <button onClick={() => setTools(t => !t)} disabled={uploading} aria-label="Attach and more" aria-expanded={tools} aria-haspopup="menu" className={`flex h-10 w-10 items-center justify-center rounded-full disabled:opacity-40 ${tools ? "bg-white/25" : "bg-white/10"}`}>{uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Paperclip className="h-4 w-4" />}</button>
                {tools && (<>
                  <div className="fixed inset-0 z-20" onClick={() => setTools(false)} aria-hidden />
                  <div role="menu" className="absolute bottom-12 left-0 z-30 w-60 overflow-hidden rounded-2xl border border-white/10 bg-[#0d0b24]/95 p-1.5 text-sm shadow-2xl backdrop-blur-xl">
                    {[
                      { label: "Photo or video", icon: ImageIcon, run: () => fileRef.current?.click() },
                      { label: "Document or file", icon: FileText, run: () => docRef.current?.click() },
                    ].map(o => (
                      <button key={o.label} role="menuitem" onClick={() => { setTools(false); o.run(); }} className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left hover:bg-white/10"><o.icon className="h-4 w-4 text-white/70" />{o.label}</button>
                    ))}
                    <div className="my-1 h-px bg-white/10" />
                    <button role="menuitem" onClick={() => { setTools(false); openVoiceMode(); }} className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left hover:bg-white/10"><Mic className="h-4 w-4 text-emerald-300" />Voice mode</button>
                    {chips.map(c => (
                      <button key={c.m} role="menuitemradio" aria-checked={mode === c.m} onClick={() => { setTools(false); setMode(c.m); }} className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left hover:bg-white/10"><c.icon className="h-4 w-4 text-cyan-300" /><span className="flex-1">{c.label}</span>{mode === c.m && <Check className="h-4 w-4 text-fuchsia-300" />}</button>
                    ))}
                    <div className="my-1 h-px bg-white/10" />
                    {!guest && <button role="menuitemcheckbox" aria-checked={webOn} onClick={() => { setTools(false); flipWeb(); }} className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left hover:bg-white/10"><Globe className="h-4 w-4 text-cyan-300" /><span className="flex-1">Search the web</span><span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${webOn ? "bg-green-400 text-black" : "bg-white/10 text-white/60"}`}>{webOn ? "On" : "Auto"}</span></button>}
                    <button role="menuitem" onClick={() => { setTools(false); setPlugSheet(true); }} className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left hover:bg-white/10"><Puzzle className="h-4 w-4 text-cyan-300" /><span className="flex-1">Plugins</span><span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-bold text-white/70">{PLUGINS.filter((p) => pluginOn(p.id)).length} on</span></button>
                    <button role="menuitemcheckbox" aria-checked={wake} onClick={() => { setTools(false); void flipWake(); }} className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left hover:bg-white/10"><Mic className="h-4 w-4 text-white/70" /><span className="flex-1">Hey Aurora</span><span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${wake ? "bg-green-400 text-black" : "bg-white/10 text-white/60"}`}>{wake ? "On" : "Off"}</span></button>
                  </div>
                </>)}
                {plugSheet && <PluginsSheet guest={guest} onClose={() => setPlugSheet(false)} onSignIn={() => needSignIn("Sign in to use Aurora’s plugins.")} />}
              </div>
              <textarea ref={inputRef} rows={1} value={input} onChange={e => setInput(e.target.value)} aria-label="Message Aurora"
                onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && settings.enterToSend) { e.preventDefault(); void send(); } }}
                onPaste={e => { const f = e.clipboardData?.files; if (f?.length) { e.preventDefault(); void attach(f); } }}
                placeholder={listening ? "Listening…" : mode === "image" ? "Describe the image…" : mode === "video" ? "Describe the video…" : mode === "music" ? "Describe the song or music…" : "Ask Aurora…"}
                className="max-h-40 min-w-0 flex-1 resize-none self-center bg-transparent px-2 py-2 text-sm leading-5 text-white outline-none placeholder:text-white/40" />
              <button onClick={openVoiceMode} aria-label="Voice mode" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-emerald-300 to-cyan-400 text-black"><Mic className="h-4 w-4" /></button>
              {loading && abortRef.current
                ? <button onClick={stop} aria-label="Stop the answer" title="Stop (Esc)" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white text-black"><Square className="h-3.5 w-3.5 fill-current" /></button>
                : <button onClick={() => void send()} disabled={loading || (!input.trim() && !pending.length)} aria-label="Send" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-cyan-400 to-fuchsia-500 text-black disabled:opacity-40"><Send className="h-4 w-4" /></button>}
            </div>
            {!guest && plans.mine && <button onClick={() => needPlan("")} aria-label="Credits left. See plans and top up" className="mx-auto mt-1.5 block w-full max-w-xs text-left">
              {plans.mine.available > 0 || plans.mine.admin ? <UsageBar mine={plans.mine} /> : <p className="text-center text-[11px] text-amber-200">Out of credits, upgrade or top up · <span className="font-semibold text-fuchsia-300">See plans</span></p>}
            </button>}
            {guest && <button onClick={() => needSignIn("Sign in to save your chats and use everything Aurora can do.")} className="mx-auto mt-1.5 block text-[10px] text-white/50">{freeLeft === null ? "2 free questions every 3 hours" : freeLeft > 0 ? `${freeLeft} free question${freeLeft === 1 ? "" : "s"} left` : "No free questions left for now"} · <span className="font-semibold text-cyan-300">Sign in</span></button>}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export default PrimeAIChat;
