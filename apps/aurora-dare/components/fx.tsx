"use client";

// Confetti and screen shake, asked for from anywhere in the game.

import { useEffect, useRef, useState } from "react";

type Effect = { kind: "confetti"; amount: number; colours?: string[] } | { kind: "shake" } | { kind: "flash"; colour: string };

const listeners = new Set<(effect: Effect) => void>();
const send = (effect: Effect) => listeners.forEach((listen) => listen(effect));

export const confetti = (amount = 150, colours?: string[]) => send({ kind: "confetti", amount, colours });
export const shake = () => send({ kind: "shake" });
export const flash = (colour = "#fff") => send({ kind: "flash", colour });

const PARTY = ["#FF2D55", "#7C3AED", "#FFD700", "#00C853", "#ffffff"];

interface Piece {
  x: number;
  y: number;
  vx: number;
  vy: number;
  spin: number;
  turn: number;
  size: number;
  colour: string;
  life: number;
}

export function Effects({ children }: { children: React.ReactNode }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const [light, setLight] = useState<{ colour: string; key: number } | null>(null);

  useEffect(() => {
    const pieces: Piece[] = [];
    let frame = 0;
    let last = 0;
    const still = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    const tick = (now: number) => {
      const element = canvas.current;
      const context = element?.getContext("2d");
      if (!element || !context) return;
      const step = Math.min(0.033, (now - last) / 1000 || 0.016);
      last = now;
      context.clearRect(0, 0, element.width, element.height);
      for (let i = pieces.length - 1; i >= 0; i--) {
        const p = pieces[i];
        p.vy += 1100 * step;
        p.vx *= 0.985;
        p.vy *= 0.985;
        p.x += p.vx * step;
        p.y += p.vy * step;
        p.turn += p.spin * step;
        p.life -= step;
        if (p.life <= 0 || p.y > element.height + 40) {
          pieces.splice(i, 1);
          continue;
        }
        context.save();
        context.translate(p.x, p.y);
        context.rotate(p.turn);
        context.globalAlpha = Math.min(1, p.life);
        context.fillStyle = p.colour;
        context.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2 + Math.abs(Math.sin(p.turn * 2)) * p.size * 0.3);
        context.restore();
      }
      if (pieces.length) frame = requestAnimationFrame(tick);
      else frame = 0;
    };

    const listen = (effect: Effect) => {
      if (still()) return;
      if (effect.kind === "shake") {
        const element = stage.current;
        if (!element) return;
        element.classList.remove("shake");
        void element.offsetWidth;
        element.classList.add("shake");
        window.setTimeout(() => element.classList.remove("shake"), 600);
        return;
      }
      if (effect.kind === "flash") {
        setLight({ colour: effect.colour, key: Date.now() });
        return;
      }
      const element = canvas.current;
      if (!element) return;
      element.width = window.innerWidth;
      element.height = window.innerHeight;
      const colours = effect.colours ?? PARTY;
      const amount = Math.min(effect.amount, 260 - pieces.length);
      for (let i = 0; i < amount; i++) {
        const left = i % 2 === 0;
        // Two cannons from the bottom corners.
        pieces.push({
          x: left ? 0 : element.width,
          y: element.height * (0.62 + Math.random() * 0.2),
          vx: (left ? 1 : -1) * (120 + Math.random() * element.width * 1.5),
          vy: -(450 + Math.random() * element.height * 1.15),
          spin: (Math.random() - 0.5) * 14,
          turn: Math.random() * 6,
          size: 7 + Math.random() * 9,
          colour: colours[Math.floor(Math.random() * colours.length)],
          life: 2 + Math.random() * 1.6,
        });
      }
      if (!frame) {
        last = performance.now();
        frame = requestAnimationFrame(tick);
      }
    };
    listeners.add(listen);
    return () => {
      listeners.delete(listen);
      cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <>
      <div ref={stage} className="relative">
        {children}
      </div>
      <canvas ref={canvas} aria-hidden className="pointer-events-none fixed inset-0 z-[60] h-full w-full" />
      {light && <div key={light.key} aria-hidden className="flash pointer-events-none fixed inset-0 z-[55]" style={{ background: light.colour }} />}
    </>
  );
}
