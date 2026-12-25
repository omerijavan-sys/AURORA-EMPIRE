// The message box: text, emoji, attachments, hold-to-record voice notes (slide up to lock, left to cancel) and smart replies.
import { useEffect, useRef, useState, type PointerEvent } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ChevronLeft, Lock, Mic, Paperclip, Send, Smile, Square, Trash, X } from "lucide-react";
import { useApp } from "../lib/ctx";
import { preview } from "../lib/preview";
import type { Message, Profile, SendInput } from "../lib/types";
import { GallerySheet, hasGallery } from "./Gallery";
import { AttachSheet } from "./Attach";
import { Picker } from "./Picker";
import { prefs } from "../lib/prefs";
import { clock, kindOfMime } from "../lib/util";
import { Avatar, Button, Sheet, SPRING } from "./ui";
import { t } from "../lib/i18n";

const EMOJI = ["😂", "❤️", "🔥", "🙏🏾", "😍", "😭", "👍🏾", "🎉", "😅", "🤝🏾", "💯", "🇰🇪", "✨", "😎", "🥲", "👀"];
const LOCK_AT = -70;
const CANCEL_AT = -110;
const MAX_FILE = 50 * 1024 * 1024;

interface Recording {
  locked: boolean;
  dx: number;
  dy: number;
}

export function Composer({
  onSend, onTyping, replyTo, replyName, onCancelReply, smartReplies, onSmartReply, mentionables = [], onSchedule,
}: {
  onSend(m: SendInput): void;
  onTyping(on: boolean): void;
  replyTo: Message | null;
  replyName: string;
  onCancelReply(): void;
  smartReplies: string[];
  onSmartReply(text: string): void;
  /** Group members who can be @mentioned. */
  mentionables?: Profile[];
  onSchedule(): void;
}) {
  const { toast } = useApp();
  const [text, setText] = useState("");
  const [emoji, setEmoji] = useState(false);
  const [rec, setRec] = useState<Recording | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [levels, setLevels] = useState<number[]>(Array(28).fill(0.1));
  const filePicker = useRef<HTMLInputElement>(null);
  const mediaPicker = useRef<HTMLInputElement>(null);
  const [gallery, setGallery] = useState(false);
  const box = useRef<HTMLTextAreaElement>(null);
  const typingTimer = useRef<number | undefined>(undefined);
  const typing = useRef(false);
  const recorder = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const samples = useRef<number[]>([]);
  const startY = useRef(0);
  const startX = useRef(0);
  const startedAt = useRef(0);
  const cleanup = useRef<() => void>(() => undefined);
  const cancelled = useRef(false);

  useEffect(() => {
    if (replyTo) box.current?.focus();
  }, [replyTo]);
  useEffect(() => () => cleanup.current(), []);

  const edit = (v: string) => {
    setText(v);
    if (box.current) {
      box.current.style.height = "auto";
      box.current.style.height = Math.min(box.current.scrollHeight, 140) + "px";
    }
    if (!typing.current && v) {
      typing.current = true;
      onTyping(true);
    }
    clearTimeout(typingTimer.current);
    typingTimer.current = window.setTimeout(() => {
      typing.current = false;
      onTyping(false);
    }, 2500);
  };

  const [attaching, setAttaching] = useState(false);
  const [picking, setPicking] = useState(false);
  // @mention suggestions for the word being typed at the cursor.
  const [caret, setCaret] = useState(0);
  const mentionQuery = mentionables.length ? /(?:^|\s)@([a-z0-9_]{0,30})$/i.exec(text.slice(0, caret))?.[1] : undefined;
  const suggestions =
    mentionQuery === undefined
      ? []
      : mentionables
          .filter((p) => p.username && (p.username.toLowerCase().startsWith(mentionQuery.toLowerCase()) || p.display_name.toLowerCase().startsWith(mentionQuery.toLowerCase())))
          .slice(0, 5);
  const mention = (p: Profile) => {
    const before = text.slice(0, caret).replace(/@[a-z0-9_]*$/i, `@${p.username} `);
    const next = before + text.slice(caret);
    edit(next);
    setCaret(before.length);
    requestAnimationFrame(() => {
      box.current?.focus();
      box.current?.setSelectionRange(before.length, before.length);
    });
  };

  const sendText = () => {
    const body = text.trim();
    if (!body) return;
    onSend({ kind: "text", body, reply_to_id: replyTo?.id ?? null });
    setText("");
    setEmoji(false);
    if (box.current) box.current.style.height = "auto";
    typing.current = false;
    onTyping(false);
    clearTimeout(typingTimer.current);
  };

  const sendFile = (f?: File, viewOnce = false) => {
    if (!f) return;
    if (f.size > MAX_FILE) {
      toast(t("Files up to 50 MB"));
      return;
    }
    // Photos and videos get a preview first, with a caption and the view-once switch.
    if (!staged && (f.type.startsWith("image/") || f.type.startsWith("video/"))) {
      setStaged({ file: f, url: URL.createObjectURL(f), once: false });
      return;
    }
    onSend({
      kind: kindOfMime(f.type),
      file: f,
      body: text.trim() || undefined,
      meta: { name: f.name, size: f.size, mime: f.type, ...(viewOnce ? { view_once: true } : {}) },
      reply_to_id: replyTo?.id ?? null,
    });
    setText("");
  };
  const [staged, setStaged] = useState<{ file: File; url: string; once: boolean } | null>(null);
  const closeStaged = () => {
    if (staged) URL.revokeObjectURL(staged.url);
    setStaged(null);
  };

  async function startRecording(e: PointerEvent<HTMLButtonElement>) {
    startY.current = e.clientY;
    startX.current = e.clientX;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    cancelled.current = false;
    setRec({ locked: false, dx: 0, dy: 0 });
    try {
      const mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      if (cancelled.current) {
        mic.getTracks().forEach((t) => t.stop());
        return;
      }
      const mime = ["audio/webm;codecs=opus", "audio/mp4", "audio/webm"].find((m) => MediaRecorder.isTypeSupported(m)) ?? "";
      const r = new MediaRecorder(mic, mime ? { mimeType: mime } : undefined);
      chunks.current = [];
      samples.current = [];
      r.ondataavailable = (ev) => {
        if (ev.data.size) chunks.current.push(ev.data);
      };
      r.start(200);
      recorder.current = r;
      startedAt.current = Date.now();
      navigator.vibrate?.(15);
      const ac = new AudioContext();
      const an = ac.createAnalyser();
      an.fftSize = 512;
      ac.createMediaStreamSource(mic).connect(an);
      const buf = new Uint8Array(an.fftSize);
      let frame = 0;
      const tick = () => {
        an.getByteTimeDomainData(buf);
        let sum = 0;
        for (const v of buf) sum += ((v - 128) / 128) ** 2;
        const level = Math.min(1, Math.sqrt(sum / buf.length) * 4.5);
        samples.current.push(level);
        setLevels((l) => [...l.slice(1), Math.max(0.08, level)]);
        setElapsed((Date.now() - startedAt.current) / 1000);
        frame = requestAnimationFrame(tick);
      };
      tick();
      cleanup.current = () => {
        cancelAnimationFrame(frame);
        void ac.close();
        mic.getTracks().forEach((t) => t.stop());
      };
    } catch {
      setRec(null);
      toast(t("Microphone permission is needed for voice notes."));
    }
  }

  function moveRecording(e: PointerEvent<HTMLButtonElement>) {
    if (!rec || rec.locked) return;
    const dy = Math.min(0, e.clientY - startY.current);
    const dx = Math.min(0, e.clientX - startX.current);
    if (dy < LOCK_AT) {
      setRec({ locked: true, dx: 0, dy: 0 });
      navigator.vibrate?.(10);
    } else if (dx < CANCEL_AT) stopRecording(false);
    else setRec({ locked: false, dx, dy });
  }

  function releaseRecording() {
    if (rec && !rec.locked) stopRecording(true);
  }

  function stopRecording(send: boolean) {
    const r = recorder.current;
    const secs = (Date.now() - startedAt.current) / 1000;
    cancelled.current = true;
    setRec(null);
    setElapsed(0);
    setLevels(Array(28).fill(0.1));
    if (!r) {
      cleanup.current();
      return;
    }
    r.onstop = () => {
      cleanup.current();
      if (!send || secs < 0.6) return;
      const blob = new Blob(chunks.current, { type: r.mimeType || "audio/webm" });
      const s = samples.current;
      const waveform = Array.from({ length: 40 }, (_, i) => {
        const part = s.slice(Math.floor((i * s.length) / 40), Math.floor(((i + 1) * s.length) / 40));
        return Math.max(0.1, Math.min(1, (part.reduce((a, b) => a + b, 0) / (part.length || 1)) * 1.6));
      });
      onSend({
        kind: "audio",
        file: blob,
        meta: { duration: Math.round(secs), waveform, mime: blob.type, name: `voice-note.${blob.type.includes("mp4") ? "m4a" : "webm"}` },
        reply_to_id: replyTo?.id ?? null,
      });
    };
    r.stop();
    recorder.current = null;
  }

  return (
    <div className="safe-bottom relative z-20 px-2.5 pb-2.5">
      <Picker open={picking} onClose={() => setPicking(false)} onSend={(m) => onSend({ ...m, reply_to_id: replyTo?.id ?? null })} toast={toast} />
      <AttachSheet
        open={attaching}
        onClose={() => setAttaching(false)}
        onMedia={() => (hasGallery() ? setGallery(true) : mediaPicker.current?.click())}
        onFile={() => filePicker.current?.click()}
        onSend={onSend}
      />
      <GallerySheet open={gallery} onClose={() => setGallery(false)} onPick={(f) => sendFile(f)} maxBytes={MAX_FILE} />
      <input
        ref={mediaPicker}
        type="file"
        hidden
        accept="image/*,video/*"
        onChange={(e) => {
          sendFile(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      {suggestions.length > 0 && (
        <div className="glass mb-2 overflow-hidden rounded-[22px]" role="listbox" aria-label={t("Mention someone")}>
          {suggestions.map((p) => (
            <button
              key={p.id}
              role="option"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => mention(p)}
              className="flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-white/[0.06]"
            >
              <Avatar name={p.display_name} color={p.accent_color} size={30} src={p.avatar_url} />
              <span className="truncate text-[0.875rem]">{p.display_name}</span>
              <span className="truncate text-[0.75rem] text-white/45">@{p.username}</span>
            </button>
          ))}
        </div>
      )}
      <Sheet open={!!staged} onClose={closeStaged} title={staged?.file.type.startsWith("video/") ? t("Send video") : t("Send photo")}>
        {staged && (
          <div className="space-y-3">
            <div className="grid max-h-[44dvh] place-items-center overflow-hidden rounded-2xl bg-black/40">
              {staged.file.type.startsWith("video/") ? (
                <video src={staged.url} controls playsInline className="max-h-[44dvh] w-full" />
              ) : (
                <img src={staged.url} alt="" className="max-h-[44dvh] w-full object-contain" />
              )}
            </div>
            <div className="glass-soft flex items-center gap-2 rounded-2xl px-3">
              <input
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder={t("Add a caption")}
                maxLength={1000}
                className="h-12 flex-1 bg-transparent"
              />
              <button
                onClick={() => setStaged({ ...staged, once: !staged.once })}
                aria-label={t("View once")}
                aria-pressed={staged.once}
                title={t("View once")}
                className={`grid h-9 w-9 place-items-center rounded-full border-2 border-dashed text-[0.875rem] font-bold transition-colors ${
                  staged.once ? "border-gold-glow bg-gold/20 text-gold-glow" : "border-white/35 text-white/60"
                }`}
              >
                1
              </button>
            </div>
            {staged.once && <p className="text-[0.78125rem] text-white/55">{t("View once: they can open it one time, and it can't be forwarded or saved in the chat.")}</p>}
            <Button
              className="w-full"
              onClick={() => {
                const { file, once } = staged;
                closeStaged();
                sendFile(file, once);
              }}
            >
              {t("Send")}
            </Button>
          </div>
        )}
      </Sheet>
      <AnimatePresence>
        {smartReplies.length > 0 && !text && !rec && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 6 }}
            transition={SPRING}
            className="mb-2 flex gap-2 overflow-x-auto px-1 no-scrollbar"
          >
            {smartReplies.map((r, i) => (
              <motion.button
                key={r}
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ ...SPRING, delay: i * 0.05 }}
                whileTap={{ scale: 0.94 }}
                onClick={() => onSmartReply(r)}
                className="glass-soft shrink-0 rounded-full border-gold/25 px-3.5 py-1.5 text-[0.8125rem] text-white/90"
              >
                <span className="mr-1 text-gold-glow">✦</span>
                {r}
              </motion.button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
      <motion.div layout transition={SPRING} className="glass overflow-hidden rounded-[28px]">
        <AnimatePresence>
          {replyTo && (
            <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={SPRING}>
              <div className="mx-2 mt-2 flex items-center gap-2 rounded-2xl border-l-[3px] border-crimson bg-white/[0.06] py-1.5 pl-3 pr-1">
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-crimson-glow">{replyName}</p>
                  <p className="truncate text-[0.8125rem] text-white/60">{preview(replyTo)}</p>
                </div>
                <button onClick={onCancelReply} className="grid h-8 w-8 place-items-center rounded-full hover:bg-white/10" aria-label={t("Cancel reply")}>
                  <X size={16} />
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
        <AnimatePresence>
          {emoji && (
            <motion.div initial={{ height: 0 }} animate={{ height: "auto" }} exit={{ height: 0 }} transition={SPRING} className="overflow-hidden">
              <div className="grid grid-cols-8 gap-1 p-2">
                {EMOJI.map((e) => (
                  <button key={e} onClick={() => edit(text + e)} className="grid h-10 place-items-center rounded-xl text-2xl hover:bg-white/10">
                    {e}
                  </button>
                ))}
              </div>
              <div className="flex gap-2 px-2 pb-1">
                <button onClick={() => { setEmoji(false); setPicking(true); }} className="glass-soft flex-1 rounded-xl py-2 text-[0.8125rem]">{t("Stickers and GIFs")}</button>
                <button onClick={() => { setEmoji(false); onSchedule(); }} className="glass-soft flex-1 rounded-xl py-2 text-[0.8125rem]">{t("Schedule")}</button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
        <div className="flex min-h-[56px] items-end gap-1 p-1.5">
          {rec ? (
            <div className="flex h-[44px] flex-1 items-center gap-3 pl-3">
              <motion.span animate={{ opacity: [1, 0.3, 1] }} transition={{ duration: 1, repeat: Infinity }} className="led-crimson h-2.5 w-2.5 rounded-full" />
              <span className="w-11 font-mono text-sm text-white/85">{clock(elapsed)}</span>
              <div className="flex h-8 flex-1 items-center gap-[2px] overflow-hidden">
                {levels.map((v, i) => (
                  <motion.span
                    key={i}
                    animate={{ height: `${v * 100}%` }}
                    transition={{ duration: 0.08 }}
                    className="w-[3px] flex-1 rounded-full"
                    style={{ background: i > levels.length - 6 ? "#ff4d64" : "#f5c66b", boxShadow: "0 0 6px rgba(255,77,100,.8)" }}
                  />
                ))}
              </div>
              {rec.locked ? (
                <button onClick={() => stopRecording(false)} className="grid h-10 w-10 place-items-center rounded-full text-red-300 hover:bg-white/10" aria-label={t("Discard")}>
                  <Trash size={19} />
                </button>
              ) : (
                <motion.span style={{ x: rec.dx }} className="flex items-center whitespace-nowrap pr-1 text-xs text-white/45">
                  <ChevronLeft size={14} />
                  {t("Slide to cancel")}
                </motion.span>
              )}
            </div>
          ) : (
            <>
              <button
                onClick={() => setEmoji(!emoji)}
                className={`grid h-11 w-11 shrink-0 place-items-center rounded-full hover:bg-white/10 ${emoji ? "text-gold-glow" : "text-white/70"}`}
                aria-label={t("Emoji")}
              >
                <Smile size={22} />
              </button>
              <textarea
                ref={box}
                value={text}
                rows={1}
                onChange={(e) => {
                  edit(e.target.value);
                  setCaret(e.target.selectionStart ?? e.target.value.length);
                }}
                onSelect={(e) => setCaret(e.currentTarget.selectionStart ?? 0)}
                placeholder={t("Message")}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey && prefs().enterToSend && window.matchMedia("(pointer:fine)").matches) {
                    e.preventDefault();
                    sendText();
                  }
                }}
                className="max-h-[140px] min-h-[44px] flex-1 resize-none bg-transparent py-[11px] text-[0.96875rem] leading-[22px] placeholder:text-white/35"
              />
              <button onClick={() => setAttaching(true)} className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-white/70 hover:bg-white/10" aria-label={t("Attach")}>
                <Paperclip size={21} />
              </button>
              <input
                ref={filePicker}
                type="file"
                hidden
                accept="audio/*,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.zip"
                onChange={(e) => {
                  sendFile(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
            </>
          )}
          <div className="relative shrink-0">
            <AnimatePresence>
              {rec && !rec.locked && (
                <motion.div
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: Math.max(-30, rec.dy / 2) }}
                  exit={{ opacity: 0 }}
                  className="glass absolute -top-[92px] left-1/2 flex h-20 w-11 -translate-x-1/2 flex-col items-center justify-start gap-1 rounded-full pt-2.5"
                >
                  <Lock size={16} className="text-gold-glow" />
                  <motion.span animate={{ y: [0, -4, 0] }} transition={{ repeat: Infinity, duration: 1 }} className="text-[0.625rem] text-white/50">
                    ▲
                  </motion.span>
                </motion.div>
              )}
            </AnimatePresence>
            {text.trim() ? (
              <motion.button
                key="send"
                initial={{ scale: 0.6, rotate: -30 }}
                animate={{ scale: 1, rotate: 0 }}
                transition={SPRING}
                whileTap={{ scale: 0.85 }}
                onClick={sendText}
                aria-label={t("Send")}
                className="grid h-11 w-11 place-items-center rounded-full bg-gradient-to-b from-[#ff5a70] to-[#b81f38] shadow-[0_0_18px_rgba(224,53,75,.7),inset_0_1px_0_rgba(255,255,255,.4)]"
              >
                <Send size={19} className="-ml-0.5" />
              </motion.button>
            ) : rec?.locked ? (
              <motion.button
                key="stop"
                initial={{ scale: 0.6 }}
                animate={{ scale: 1 }}
                transition={SPRING}
                whileTap={{ scale: 0.85 }}
                onClick={() => stopRecording(true)}
                aria-label={t("Send voice note")}
                className="grid h-11 w-11 place-items-center rounded-full bg-gradient-to-b from-[#ff5a70] to-[#b81f38] shadow-[0_0_18px_rgba(224,53,75,.7)]"
              >
                <Send size={19} className="-ml-0.5" />
              </motion.button>
            ) : (
              <motion.button
                key="mic"
                initial={{ scale: 0.6 }}
                animate={{ scale: rec ? 1.45 : 1, x: rec?.dx ? rec.dx / 4 : 0 }}
                transition={SPRING}
                onPointerDown={(e) => void startRecording(e)}
                onPointerMove={moveRecording}
                onPointerUp={releaseRecording}
                onPointerCancel={() => stopRecording(false)}
                onContextMenu={(e) => e.preventDefault()}
                aria-label={t("Hold to record voice note")}
                className={`grid h-11 w-11 touch-none select-none place-items-center rounded-full ${
                  rec ? "bg-gradient-to-b from-[#ff5a70] to-[#b81f38] shadow-[0_0_28px_rgba(224,53,75,.9)]" : "text-white/80 hover:bg-white/10"
                }`}
              >
                {rec ? <Square size={14} fill="currentColor" className="opacity-0" /> : null}
                <Mic size={21} className={rec ? "absolute" : ""} />
              </motion.button>
            )}
          </div>
        </div>
      </motion.div>
    </div>
  );
}
