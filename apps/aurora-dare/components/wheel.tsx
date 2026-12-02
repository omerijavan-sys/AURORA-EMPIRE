"use client";

import { useEffect, useRef, useState } from "react";
import { PUNISHMENTS, WHEEL_SIZE } from "@/lib/content/punishments";
import { buzz, sounds } from "@/lib/sound";
import { sliceAt, wheelAngle } from "@/lib/spin";
import type { Player, WheelSpin } from "@/lib/types";
import { Name } from "./choose";
import { confetti, flash, shake } from "./fx";
import { Button } from "./ui";

const PAINT = [
  ["#FF2D55", "#ffffff"],
  ["#FFD700", "#0A0A0A"],
  ["#7C3AED", "#ffffff"],
  ["#00C853", "#0A0A0A"],
  ["#ffffff", "#0A0A0A"],
] as const;

const SIZE = 720;

/** The wheel itself, drawn once and then only turned. */
function drawFace(slices: number[]): HTMLCanvasElement {
  const face = document.createElement("canvas");
  face.width = face.height = SIZE;
  const c = face.getContext("2d")!;
  const mid = SIZE / 2;
  const radius = mid - 34;
  const sector = (Math.PI * 2) / slices.length;
  slices.forEach((index, i) => {
    const [fill, ink] = PAINT[i % PAINT.length];
    const from = -Math.PI / 2 + i * sector;
    c.beginPath();
    c.moveTo(mid, mid);
    c.arc(mid, mid, radius, from, from + sector);
    c.closePath();
    c.fillStyle = fill;
    c.fill();
    c.save();
    c.translate(mid, mid);
    c.rotate(from + sector / 2);
    c.fillStyle = ink;
    c.textAlign = "right";
    c.textBaseline = "middle";
    c.font = "38px Bungee, Impact, sans-serif";
    c.fillText(PUNISHMENTS[index].short, radius - 22, 3, radius - 130);
    c.restore();
  });
  c.beginPath();
  c.arc(mid, mid, radius + 13, 0, Math.PI * 2);
  c.lineWidth = 30;
  c.strokeStyle = "#17101F";
  c.stroke();
  slices.forEach((_, i) => {
    const a = -Math.PI / 2 + i * sector;
    c.beginPath();
    c.arc(mid + Math.cos(a) * (radius + 13), mid + Math.sin(a) * (radius + 13), 12, 0, Math.PI * 2);
    c.fillStyle = "#FFD700";
    c.fill();
  });
  c.beginPath();
  c.arc(mid, mid, 74, 0, Math.PI * 2);
  c.fillStyle = "#0A0A0A";
  c.fill();
  c.lineWidth = 12;
  c.strokeStyle = "#FFD700";
  c.stroke();
  c.fillStyle = "#FF2D55";
  c.font = "88px Bungee, Impact, sans-serif";
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.fillText("!", mid, mid + 6);
  return face;
}

interface Props {
  player: Player;
  reason: "failed" | "refused";
  wheel: WheelSpin | null;
  landed: boolean;
  /** False on the phone of someone who is only watching. */
  canAct: boolean;
  onSpin: () => void;
  onLanded: (wheelId: number) => void;
  onDone: () => void;
}

export function PunishmentWheel({ player, reason, wheel, landed, canAct, onSpin, onLanded, onDone }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  // A wheel that had already stopped when this screen opened is shown at rest. Otherwise this phone's own
  // animation decides when the answer appears, so a friend's phone is never cut short.
  const [stopped, setStopped] = useState<number | null>(landed && wheel ? wheel.id : null);
  const done = !!wheel && stopped === wheel.id;
  const land = useRef(onLanded);
  land.current = onLanded;
  const settled = useRef(stopped);
  settled.current = stopped;

  useEffect(() => {
    sounds.buzzer();
    buzz([250, 100, 250]);
    shake();
    flash("#ff0f2f");
  }, []);

  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    element.width = element.height = SIZE;
    const c = element.getContext("2d");
    if (!c) return;
    const slices = wheel?.slices ?? Array.from({ length: WHEEL_SIZE }, (_, i) => i);
    let face = drawFace(slices);
    // The words are drawn again once the party font has arrived.
    let gone = false;
    document.fonts?.ready.then(() => !gone && (face = drawFace(slices)));
    const mid = SIZE / 2;
    const started = performance.now();
    const already = !!wheel && settled.current === wheel.id;
    let frame = 0;
    let slice = -1;
    let clackedAt = 0;
    let kick = 0;
    let finished = already;
    if (wheel && !already) sounds.drumroll(wheel.duration / 1000 - 0.8);

    const finish = () => {
      if (finished || !wheel) return;
      finished = true;
      setStopped(wheel.id);
      sounds.boom();
      sounds.womp();
      buzz([300, 80, 120]);
      shake();
      flash("#FFD700");
      confetti(120, ["#FFD700", "#FF2D55", "#ffffff"]);
      land.current(wheel.id);
    };
    const timer = wheel && !already ? window.setTimeout(finish, wheel.duration + 300) : 0;

    const draw = (now: number) => {
      frame = requestAnimationFrame(draw);
      const ms = now - started;
      const angle = !wheel ? ms / 90 : already ? wheel.to : wheelAngle(wheel, ms);
      if (wheel && !already && !finished) {
        const next = sliceAt(angle, slices.length);
        if (next !== slice) {
          slice = next;
          if (now - clackedAt > 40) {
            clackedAt = now;
            sounds.clack();
            kick = 1;
          }
        }
        if (ms >= wheel.duration) finish();
      }
      c.clearRect(0, 0, SIZE, SIZE);
      c.save();
      c.translate(mid, mid);
      c.rotate((angle * Math.PI) / 180);
      c.drawImage(face, -mid, -mid);
      c.restore();
      // The winning slice flashes once the wheel has stopped.
      if (wheel && finished) {
        const sector = (Math.PI * 2) / slices.length;
        const from = -Math.PI / 2 + wheel.winner * sector + (wheel.to * Math.PI) / 180;
        c.beginPath();
        c.moveTo(mid, mid);
        c.arc(mid, mid, mid - 36, from, from + sector);
        c.closePath();
        c.lineWidth = 16;
        c.strokeStyle = Math.floor(now / 220) % 2 ? "#ffffff" : "#0A0A0A";
        c.stroke();
      }
      // The flapper at the top, knocked aside by every peg.
      kick *= 0.82;
      c.save();
      c.translate(mid, 22);
      c.rotate(-kick * 0.5);
      c.beginPath();
      c.moveTo(-38, -20);
      c.lineTo(38, -20);
      c.lineTo(0, 86);
      c.closePath();
      c.fillStyle = "#FFD700";
      c.fill();
      c.lineWidth = 8;
      c.strokeStyle = "#0A0A0A";
      c.stroke();
      c.restore();
    };
    frame = requestAnimationFrame(draw);
    return () => {
      gone = true;
      cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
    // A wheel is known by its number.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wheel?.id]);

  const punishment = wheel ? PUNISHMENTS[wheel.slices[wheel.winner]] : null;

  return (
    <div className="flex flex-1 flex-col gap-4 short:gap-2">
      <Name player={player}>
        <p className="mt-1 font-display text-2xl uppercase text-pink">{reason === "refused" ? "refused!" : "failed!"}</p>
      </Name>
      {/* Once it stops, the wheel makes room for the forfeit and its button. */}
      <canvas ref={canvas} className={`mx-auto aspect-square w-full transition-[max-width] duration-500 ${done ? "max-w-[min(340px,38vh)] [@media(max-height:680px)]:max-w-[min(300px,30vh)]" : "max-w-[min(420px,45vh)]"}`} role="img" aria-label="Punishment wheel" />
      <div className="mt-auto flex flex-col gap-4 short:gap-3" aria-live="assertive">
        {!wheel &&
          (canAct ? (
            <Button className="beat !min-h-[76px] text-2xl" quiet onClick={onSpin} data-testid="spin-wheel">
              Spin the punishment wheel
            </Button>
          ) : (
            <p className="text-center text-xl font-bold text-mist">Waiting for the wheel...</p>
          ))}
        {wheel && !done && <p className="beat text-center font-display text-2xl uppercase text-gold">Round and round...</p>}
        {done && punishment && (
          <>
            <div className="pop card !border-gold p-4 text-center short:p-3" data-testid="punishment">
              <p className="text-2xl font-extrabold leading-snug short:text-xl">{punishment.full}</p>
              {punishment.swap && <p className="mt-2 text-base font-bold text-mist short:mt-1 short:text-sm">{punishment.swap}</p>}
            </div>
            {canAct && (
              <Button tone="green" className="!min-h-[64px] text-xl" onClick={onDone} data-testid="punished">
                Forfeit done
              </Button>
            )}
          </>
        )}
      </div>
    </div>
  );
}
