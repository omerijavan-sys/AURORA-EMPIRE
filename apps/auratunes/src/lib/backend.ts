/**
 * Talking to Primegram's database (Supabase). Everything goes through `rpc`: the tables are closed to the API, and
 * each function checks the AuraTunes key itself. The publishable key below is public by design, as in the other apps.
 *
 * The backend is off unless the app is built with NEXT_PUBLIC_AURATUNES_BACKEND=1. Turn it on only after the
 * migration in backend/migrations/20261209120000_auratunes.sql is applied and Primegram knows the app.
 */
import { GENRES, type CoverArtKind, type Track } from "./tracks";

export const BACKEND_ON = process.env.NEXT_PUBLIC_AURATUNES_BACKEND === "1";

export const SITE = "https://aurora-empire.vercel.app";
/** The only web address Primegram sends a sign-in back to. */
export const HOME = `${SITE}/auratunes/`;
export const CONNECT = "https://primegramx.co.ke/connect";
const BASE = "https://nrtvvddlnreqskzqksss.supabase.co";
const KEY = "sb_publishable_162c4qCCxAvlUjAXeczauw_ir2m2XwI"; // public by design

export const OFFLINE = "That didn’t go through. Check your connection and try again.";

/** A refusal from the database. `say` is the database's own message, safe to show, or "" for anything else. */
export class BackendError extends Error {
  constructor(public say: string) {
    super(say || "refused");
  }
}

export async function rpc<T>(name: string, body: Record<string, unknown>): Promise<T> {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), 15000);
  try {
    const response = await fetch(`${BASE}/rest/v1/rpc/${name}`, {
      method: "POST",
      headers: { apikey: KEY, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: stop.signal,
    });
    const text = await response.text();
    const answer = text ? JSON.parse(text) : null;
    if (response.ok) return answer as T;
    throw new BackendError(answer?.code === "P0001" && typeof answer.message === "string" ? answer.message : "");
  } finally {
    clearTimeout(timer);
  }
}

/* ---------- reading tracks safely ---------- */
const ARTS: CoverArtKind[] = ["rings", "sun", "grid", "waves", "orbs", "neural"];
const COLOR = /^#[0-9A-Fa-f]{6}$/;
const isInt = (v: unknown, min: number, max: number): v is number => Number.isInteger(v) && (v as number) >= min && (v as number) <= max;
const isText = (v: unknown, max: number): v is string => typeof v === "string" && v.length > 0 && v.length <= max;

/** A track from the server, or null if anything about it looks wrong. */
export function parseTrack(raw: unknown): Track | null {
  if (!raw || typeof raw !== "object") return null;
  const t = raw as Record<string, unknown>;
  const palette = t.palette;
  if (
    !isText(t.id, 60) || !/^[a-z0-9-]+$/.test(t.id) || !isText(t.title, 80) || !isText(t.artist, 60) ||
    !GENRES.includes(t.genre as Track["genre"]) || !isInt(t.bpm, 40, 220) || !isText(t.key, 12) ||
    !isInt(t.root, 24, 96) || (t.mode !== "min" && t.mode !== "maj") || !isInt(t.duration, 10, 1200) ||
    !isInt(t.plays, 0, Number.MAX_SAFE_INTEGER) || !isInt(t.priceKes, 0, 100000) || !ARTS.includes(t.art as CoverArtKind) ||
    !isInt(t.seed, 1, 100000) || !Array.isArray(palette) || palette.length !== 3 || !palette.every((c) => typeof c === "string" && COLOR.test(c))
  ) {
    return null;
  }
  return {
    id: t.id,
    title: t.title,
    artist: t.artist,
    verified: t.verified === true,
    genre: t.genre as Track["genre"],
    bpm: t.bpm,
    key: t.key,
    root: t.root,
    mode: t.mode,
    duration: t.duration,
    plays: t.plays,
    priceKes: t.priceKes,
    isAi: t.isAi === true,
    featured: t.featured === true,
    blurb: typeof t.blurb === "string" ? t.blurb.slice(0, 300) : "",
    palette: palette as [string, string, string],
    art: t.art as CoverArtKind,
    seed: t.seed,
  };
}

/** The catalogue from the server, or null when it can't be reached or sends nothing usable. */
export async function loadCatalog(): Promise<Track[] | null> {
  try {
    const got = await rpc<unknown>("auratunes_catalog", { p_sort: "new" });
    if (!Array.isArray(got)) return null;
    const tracks = got.map(parseTrack).filter((t): t is Track => t !== null);
    return tracks.length ? tracks : null;
  } catch {
    return null;
  }
}
