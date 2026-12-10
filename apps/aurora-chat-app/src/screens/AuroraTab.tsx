// Aurora AI: a private chat with the assistant, by text or voice, kept on this device.
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Mic, Send, Sparkles, Volume2, VolumeX } from "lucide-react";
import { backend } from "../lib/backend";
import { useApp } from "../lib/ctx";
import type { AiMessage } from "../lib/types";
import { Avatar, IconButton, SPRING } from "../components/ui";
import { RichText } from "../components/Bubble";
import { TabHeader } from "../components/TabHeader";
import { t } from "../lib/i18n";

const HISTORY = "aurora-ai-history";
const IDEAS = [
  "Draft a polite follow-up to a client",
  "Translate “See you tomorrow at 9” to Swahili",
  "Ideas for a group trip to Diani",
  "Help me reply to a tough message",
];

interface Recognition {
  lang: string;
  interimResults: boolean;
  onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
  onend: () => void;
  start(): void;
  stop(): void;
}
type RecognitionCtor = new () => Recognition;

export function AuroraTab() {
  const { me, toast } = useApp();
  const [chat, setChat] = useState<AiMessage[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(HISTORY) ?? "[]");
    } catch {
      return [];
    }
  });
  const [text, setText] = useState("");
  const [thinking, setThinking] = useState(false);
  const [listening, setListening] = useState(false);
  const [speak, setSpeak] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const rec = useRef<Recognition | null>(null);

  useEffect(() => {
    localStorage.setItem(HISTORY, JSON.stringify(chat.slice(-40)));
    end.current?.scrollIntoView({ behavior: "smooth" });
  }, [chat, thinking]);

  const ask = async (q: string) => {
    const t = q.trim();
    if (!t || thinking) return;
    const next: AiMessage[] = [...chat, { role: "user", content: t }];
    setChat(next);
    setText("");
    setThinking(true);
    try {
      const answer = (await backend.ai({ mode: "chat", messages: next })).text ?? "…";
      setChat([...next, { role: "assistant", content: answer }]);
      if (speak && "speechSynthesis" in window) {
        speechSynthesis.cancel();
        speechSynthesis.speak(new SpeechSynthesisUtterance(answer.replace(/\*\*/g, "")));
      }
    } catch (e) {
      setChat([...next, { role: "assistant", content: `⚠️ ${(e as Error).message}` }]);
    } finally {
      setThinking(false);
    }
  };

  const talk = () => {
    const w = window as Window & { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
    const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!Ctor) {
      toast(t("Voice input is not supported in this browser."));
      return;
    }
    if (listening) {
      rec.current?.stop();
      return;
    }
    const r = new Ctor();
    r.lang = navigator.language || "en-KE";
    r.interimResults = true;
    let heard = "";
    r.onresult = (e) => {
      heard = Array.from(e.results).map((x) => x[0].transcript).join("");
      setText(heard);
    };
    r.onend = () => {
      setListening(false);
      if (heard) void ask(heard);
    };
    rec.current = r;
    r.start();
    setListening(true);
  };

  return (
    <div className="flex h-full flex-col">
      <TabHeader
        title={t("Aurora AI")}
        action={
          <IconButton label={speak ? t("Voice replies on") : t("Voice replies off")} onClick={() => setSpeak(!speak)} glow={speak ? "gold" : undefined}>
            {speak ? <Volume2 size={20} /> : <VolumeX size={20} />}
          </IconButton>
        }
      />
      <div className="flex-1 overflow-y-auto px-3 pb-44 pt-2 no-scrollbar">
        {!chat.length && (
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={SPRING} className="mt-6 flex flex-col items-center text-center">
            <motion.div animate={{ scale: [1, 1.06, 1] }} transition={{ duration: 3, repeat: Infinity }}>
              <Avatar name="Aurora" size={84} ai />
            </motion.div>
            <h2 className="mt-4 text-xl font-bold">Habari {me.display_name.split(" ")[0]} 👋🏾</h2>
            <p className="mt-1 max-w-xs text-sm text-white/55">{t("I’m Aurora, your copilot. Ask by text or tap the mic to talk.")}</p>
            <div className="mt-6 grid w-full gap-2">
              {IDEAS.map((idea) => (
                <motion.button key={idea} whileTap={{ scale: 0.97 }} onClick={() => void ask(t(idea))} className="glass-soft rounded-2xl px-4 py-3 text-left text-sm">
                  <Sparkles size={14} className="mr-2 inline text-gold-glow" />
                  {t(idea)}
                </motion.button>
              ))}
            </div>
          </motion.div>
        )}
        <div className="flex flex-col gap-2">
          {chat.map((m, i) => (
            <motion.div
              key={i}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={SPRING}
              className={`max-w-[86%] rounded-[20px] px-3.5 py-2.5 text-[0.9375rem] ${
                m.role === "user" ? "bubble-out self-end rounded-br-md" : "bubble-in self-start rounded-bl-md border-gold/20"
              }`}
            >
              {m.role === "assistant" ? <RichText text={m.content} className="space-y-0.5 leading-[22px]" /> : <p className="whitespace-pre-wrap">{m.content}</p>}
            </motion.div>
          ))}
          <AnimatePresence>
            {thinking && (
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="bubble-in flex w-fit items-center gap-2 rounded-[20px] px-4 py-3">
                <Sparkles size={15} className="animate-pulse text-gold-glow" />
                <span className="text-sm text-white/60">{t("Aurora is thinking…")}</span>
              </motion.div>
            )}
          </AnimatePresence>
          <div ref={end} />
        </div>
      </div>
      <div className="absolute inset-x-0 bottom-[84px] px-3">
        <div className="glass flex min-h-[56px] items-center gap-1 rounded-[28px] p-1.5 pl-4">
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && void ask(text)}
            placeholder={listening ? t("Listening…") : t("Ask Aurora anything")}
            className="h-11 min-w-0 flex-1 bg-transparent placeholder:text-white/35"
          />
          {chat.length > 0 && (
            <button onClick={() => setChat([])} className="px-2 text-xs text-white/40">
              {t("Clear")}
            </button>
          )}
          <motion.button
            whileTap={{ scale: 0.85 }}
            onClick={talk}
            aria-label={t("Talk to Aurora")}
            animate={listening ? { boxShadow: ["0 0 0px rgba(224,53,75,.9)", "0 0 26px rgba(224,53,75,.9)", "0 0 0px rgba(224,53,75,.9)"] } : {}}
            transition={{ duration: 1.2, repeat: listening ? Infinity : 0 }}
            className={`grid h-11 w-11 place-items-center rounded-full ${listening ? "led-crimson" : "hover:bg-white/10"}`}
          >
            <Mic size={20} />
          </motion.button>
          <motion.button
            whileTap={{ scale: 0.85 }}
            onClick={() => void ask(text)}
            disabled={!text.trim() || thinking}
            aria-label={t("Send")}
            className="grid h-11 w-11 place-items-center rounded-full bg-gradient-to-b from-[#ff5a70] to-[#b81f38] shadow-[0_0_16px_rgba(224,53,75,.6)] disabled:opacity-40"
          >
            <Send size={18} />
          </motion.button>
        </div>
      </div>
    </div>
  );
}
