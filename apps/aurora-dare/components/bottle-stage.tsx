"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { drawBottle, drawTable, drawTrail, onTable, viewFor, type View } from "@/lib/bottle3d";
import { COLOURS } from "@/lib/game";
import { buzz, sounds } from "@/lib/sound";
import { seatAngle, seatAt, slackFor, spinAngle } from "@/lib/spin";
import type { Player, Spin } from "@/lib/types";

interface Props {
  players: Player[];
  /** The spin to play, or null when the bottle is resting. */
  spin: Spin | null;
  /** Where the neck points at rest. */
  rest: number;
  /** The player who has just been picked. */
  chosenId: string | null;
  onLanded?: (spinId: number) => void;
  /** Tapping the bottle itself spins it. */
  onTap?: () => void;
  /** The phone's own player, marked with "you". */
  myId?: string | null;
  /** Leaves out the name tags, for the front page. */
  bare?: boolean;
}

export function BottleStage({ players, spin, rest, chosenId, onLanded, onTap, myId, bare = false }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [view, setView] = useState<View | null>(null);
  const [passing, setPassing] = useState<number | null>(null);
  // The drawing loop reads the newest values without being restarted by them.
  const latest = useRef({ players, rest, chosenId, onLanded });
  latest.current = { players, rest, chosenId, onLanded };
  const running = useRef<{ spin: Spin; started: number; done: boolean; seat: number | null; tickedAt: number } | null>(null);

  useLayoutEffect(() => {
    const element = box.current;
    if (!element) return;
    const measure = () => {
      const width = element.clientWidth;
      const height = element.clientHeight;
      if (width && height) setView(viewFor(width, height));
    };
    measure();
    const watcher = typeof ResizeObserver === "function" ? new ResizeObserver(measure) : null;
    watcher?.observe(element);
    window.addEventListener("resize", measure);
    return () => {
      watcher?.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, []);

  useEffect(() => {
    if (!spin) {
      running.current = null;
      setPassing(null);
      return;
    }
    if (running.current?.spin.id === spin.id) return;
    running.current = { spin, started: performance.now(), done: false, seat: null, tickedAt: 0 };
    sounds.drumroll(Math.max(0.6, spin.duration / 1000 - 0.45));
    buzz(40);
    // A hidden tab stops drawing, so the spin also ends on a clock.
    const timer = window.setTimeout(() => land(spin.id), spin.duration + 400);
    return () => window.clearTimeout(timer);
    // The spin is known by its number; a new object with the same number is the same spin.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spin?.id]);

  function land(id: number) {
    const run = running.current;
    if (!run || run.done || run.spin.id !== id) return;
    run.done = true;
    sounds.crash();
    buzz([80, 40, 160]);
    latest.current.onLanded?.(id);
  }

  useEffect(() => {
    const element = canvas.current;
    if (!element || !view) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    element.width = Math.round(view.width * ratio);
    element.height = Math.round(view.height * ratio);
    const context = element.getContext("2d");
    if (!context) return;
    const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    let frame = 0;
    let lastDraw = 0;

    const draw = (now: number) => {
      frame = requestAnimationFrame(draw);
      const run = running.current;
      const spinning = !!run && !run.done;
      // Resting, only the lights move, so half the frames are enough.
      if (!spinning && now - lastDraw < 90) return;
      lastDraw = now;
      const { players: seats, rest: resting, chosenId: chosen } = latest.current;
      const count = seats.length;
      let angle = resting;
      let speed = 0;
      let lift = 0;
      if (run) {
        const ms = run.done ? run.spin.duration : now - run.started;
        const slack = count ? slackFor(run.spin.to, count) : 9;
        angle = spinAngle(run.spin, ms, slack);
        if (!run.done) {
          speed = (angle - spinAngle(run.spin, ms - 16, slack)) / 0.016;
          lift = Math.max(0, Math.min(1, speed / 900)) * 0.16;
          const seat = count ? seatAt(angle, count) : null;
          if (seat !== run.seat) {
            run.seat = seat;
            setPassing(seat);
            if (now - run.tickedAt > 45 && ms > 300) {
              run.tickedAt = now;
              sounds.tick(1.25 - Math.min(0.5, Math.abs(speed) / 2600));
              if (Math.abs(speed) < 260) buzz(8);
            }
          }
          if (ms >= run.spin.duration) land(run.spin.id);
        }
      }
      const chosenIndex = seats.findIndex((p) => p.id === chosen);
      const lit = chosenIndex >= 0 ? chosenIndex : spinning ? run!.seat : null;
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      context.clearRect(0, 0, view.width, view.height);
      drawTable(context, view, {
        colours: seats.map((p) => COLOURS[p.colour % COLOURS.length]),
        lit,
        chosen: chosenIndex >= 0,
        time: still ? 0 : now / 1000,
      });
      drawTrail(context, view, angle, speed);
      // Idle, the bottle breathes a little so it looks alive and asks to be spun.
      const idle = !run && chosenIndex < 0 && !still ? Math.sin(now / 420) * 2.2 : 0;
      drawBottle(context, view, angle + idle, lift);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [view]);

  const small = players.length > 8;
  return (
    <div ref={box} className="relative mx-auto aspect-[1/0.94] w-full max-w-[520px]">
      <canvas
        ref={canvas}
        className="absolute inset-0 h-full w-full"
        role="img"
        aria-label={onTap ? "Bottle. Tap to spin" : "Spin the bottle table"}
        onClick={onTap}
      />
      {view &&
        !bare &&
        players.map((player, index) => {
          const [x, y] = onTable(view, seatAngle(index, players.length), 2.34);
          const chosen = player.id === chosenId;
          const lit = chosen || (chosenId === null && passing === index);
          const colour = COLOURS[player.colour % COLOURS.length];
          // Names stay on the screen however far round the side they sit.
          const half = (small ? 38 : 48) * (lit ? 1.25 : 1);
          const left = Math.max(half, Math.min(view.width - half, x));
          const top = Math.max(16, Math.min(view.height - 16, y));
          return (
            <span
              key={player.id}
              className={`pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 truncate rounded-full border-2 text-center font-display leading-none transition-transform duration-100 ${small ? "max-w-[76px] px-2 py-1 text-[10px]" : "max-w-[96px] px-3 py-1.5 text-xs"} ${lit ? "z-10 scale-125" : ""} ${chosen ? "beat" : ""}`}
              style={{
                left,
                top,
                borderColor: colour,
                background: lit ? colour : "rgba(10,10,10,0.88)",
                color: lit ? "#0A0A0A" : "#fff",
                boxShadow: lit ? `0 0 22px ${colour}` : "none",
              }}
            >
              {player.name}
              {player.id === myId ? " (you)" : ""}
            </span>
          );
        })}
    </div>
  );
}
