// The Kenya-wide board. It stays off until the database file (supabase/kenya-board.sql) has been run and
// the game is built with NEXT_PUBLIC_KENYA_BOARD=on. Nothing is sent unless a player chooses to join it.

import { randomId } from "./random";
import { service, type Service } from "./room/transport";
import type { BoardKind } from "./stats";
import type { Tally } from "./types";

export const kenyaOpen = () => process.env.NEXT_PUBLIC_KENYA_BOARD === "on" && !!service();

export interface KenyaRow {
  name: string;
  score: number;
}

export type KenyaBoard = Extract<BoardKind, "bravest" | "dares" | "refused">;

async function call<T>(fn: string, body: unknown, online: Service): Promise<T> {
  const response = await fetch(`${online.url.replace(/\/$/, "")}/rest/v1/rpc/${fn}`, {
    method: "POST",
    headers: { apikey: online.key, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`The board did not answer (${response.status}).`);
  const text = await response.text();
  return (text ? JSON.parse(text) : null) as T;
}

export async function topKenya(board: KenyaBoard, online: Service = service()!): Promise<KenyaRow[]> {
  const rows = await call<KenyaRow[]>("aurora_dare_top", { p_board: board }, online);
  return Array.isArray(rows) ? rows.filter((r) => typeof r?.name === "string" && typeof r?.score === "number") : [];
}

/** A random number for this phone, kept so its row can be updated. It says nothing about the owner. */
export function deviceNumber(): string {
  const key = "aurora-dare:v1:device";
  const make = () => {
    if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
    const hex = Array.from(randomId(32), (c) => (c.charCodeAt(0) % 16).toString(16)).join("");
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20)}`;
  };
  try {
    const kept = window.localStorage.getItem(key);
    if (kept) return kept;
    const fresh = make();
    window.localStorage.setItem(key, fresh);
    return fresh;
  } catch {
    return make();
  }
}

export async function reportToKenya(name: string, tally: Tally, device: string, online: Service = service()!): Promise<void> {
  await call("aurora_dare_report", { p_device: device, p_name: name, p_dares: Math.min(tally.dares, tally.passed), p_points: tally.points, p_refused: tally.refused }, online);
}
