// A voice note player with a waveform you can tap to seek, and 1x / 1.5x / 2x speed.
import { useEffect, useRef, useState, type PointerEvent } from "react";
import { motion } from "motion/react";
import { Pause, Play } from "lucide-react";
import { clock } from "../lib/util";
import { SPRING } from "./ui";
import { t } from "../lib/i18n";

const SPEEDS = [1, 1.5, 2];

export function VoiceNote({ src, duration = 0, waveform, mine }: { src?: string; duration?: number; waveform?: number[]; mine: boolean }) {
  const audio = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [at, setAt] = useState(0);
  const [speed, setSpeed] = useState(1);
  const [length, setLength] = useState(duration);
  const frame = useRef(0);
  const started = useRef(0);
  const speedRef = useRef(speed);
  speedRef.current = speed;
  const bars = (waveform?.length ? waveform : Array.from({ length: 36 }, (_, i) => 0.3 + 0.6 * Math.abs(Math.sin(i * 1.3)))).slice(0, 48);

  useEffect(
    () => () => {
      cancelAnimationFrame(frame.current);
      audio.current?.pause();
    },
    [],
  );

  const tick = () => {
    if (audio.current) setAt(audio.current.currentTime);
    else {
      const t = ((performance.now() - started.current) / 1000) * speedRef.current;
      setAt(t);
      if (t >= length) {
        setPlaying(false);
        setAt(0);
        return;
      }
    }
    frame.current = requestAnimationFrame(tick);
  };

  const toggle = () => {
    if (playing) {
      audio.current?.pause();
      cancelAnimationFrame(frame.current);
      setPlaying(false);
      return;
    }
    if (src) {
      if (!audio.current) {
        const a = new Audio(src);
        a.onloadedmetadata = () => {
          if (isFinite(a.duration)) setLength(a.duration);
        };
        a.onended = () => {
          setPlaying(false);
          setAt(0);
          cancelAnimationFrame(frame.current);
        };
        audio.current = a;
      }
      audio.current.playbackRate = speed;
      audio.current.play().catch(() => setPlaying(false));
    } else started.current = performance.now() - (at / speed) * 1000;
    setPlaying(true);
    frame.current = requestAnimationFrame(tick);
  };

  const nextSpeed = () => {
    const s = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length];
    if (!audio.current && playing) started.current = performance.now() - (at / s) * 1000;
    setSpeed(s);
    if (audio.current) audio.current.playbackRate = s;
  };

  const seek = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const t = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * (length || 1);
    if (audio.current) audio.current.currentTime = t;
    else started.current = performance.now() - (t / speed) * 1000;
    setAt(t);
  };

  const done = length ? at / length : 0;
  return (
    <div className="flex w-[min(260px,62vw)] items-center gap-2.5 py-0.5">
      <motion.button
        whileTap={{ scale: 0.85 }}
        transition={SPRING}
        onClick={toggle}
        aria-label={playing ? t("Pause") : t("Play")}
        className={`grid h-10 w-10 shrink-0 place-items-center rounded-full ${mine ? "bg-white/20" : "bg-white/10"} shadow-[inset_0_1px_0_rgba(255,255,255,.3)]`}
      >
        {playing ? <Pause size={18} fill="currentColor" /> : <Play size={18} fill="currentColor" className="ml-0.5" />}
      </motion.button>
      <div className="min-w-0 flex-1">
        <div className="flex h-8 cursor-pointer items-center gap-[2px]" onPointerDown={seek}>
          {bars.map((v, i) => {
            const past = i / bars.length < done;
            return (
              <motion.span
                key={i}
                className="w-[3px] flex-1 rounded-full"
                animate={{ height: `${Math.max(14, v * 100) * (playing && past && i / bars.length > done - 0.06 ? 1.15 : 1)}%` }}
                style={{
                  background: past ? (mine ? "#f5c66b" : "#ff4d64") : "rgb(var(--ink) / .32)",
                  boxShadow: past ? `0 0 6px ${mine ? "rgba(245,198,107,.9)" : "rgba(255,77,100,.9)"}` : "none",
                }}
              />
            );
          })}
        </div>
        <div className="mt-0.5 flex items-center justify-between text-[0.6875rem] text-white/55">
          <span className="font-mono">{clock(playing || at ? at : length)}</span>
          <button onClick={nextSpeed} className="rounded-full bg-white/10 px-1.5 py-px font-semibold text-white/80">
            {speed}x
          </button>
        </div>
      </div>
    </div>
  );
}
