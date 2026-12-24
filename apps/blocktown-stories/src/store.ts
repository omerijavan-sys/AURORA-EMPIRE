import type { Idea } from '../shared/ideas';
import type { Play } from '../shared/play';
import type { Series } from '../shared/series';

/** What the app remembers between visits. Nothing here ever throws: a full or blocked storage must not stop a story. */
export interface Draft { mode: string; idea: string; script: string; seriesId: string | null; /** The part the script belongs to, or null. */ part: number | null; title: string; /** The lines, if the script is a dialogue that belongs to no series. */ play?: Play }
const KEYS = { series: 'blocktown-series', history: 'blocktown-history', draft: 'blocktown-draft' } as const;

type Box = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
let warned: (message: string) => void = () => undefined;
export const onStorageTrouble = (listener: typeof warned) => { warned = listener; };

const box = (): Box | null => { try { return globalThis.localStorage ?? null; } catch { return null; } };

export function read(key: string): string | null { try { return box()?.getItem(key) ?? null; } catch { return null; } }
export function write(key: string, value: string): boolean {
  try { const b = box(); if (!b) return false; b.setItem(key, value); return true; } catch { return false; }
}

function load<T>(key: string, ok: (v: unknown) => v is T, fallback: T): T {
  const raw = read(key);
  if (raw === null) return fallback;
  try {
    const value: unknown = JSON.parse(raw);
    if (ok(value)) return value;
  } catch { /* damaged */ }
  // Keep the damaged copy aside instead of writing over it.
  write(`${key}-damaged`, raw);
  return fallback;
}

const isPlay = (v: unknown): v is Play => { const p = v as Play; return !!p && Array.isArray(p.lines) && p.lines.length > 0 && p.lines.every((l) => typeof l?.line === 'string' && typeof l.speaker === 'string') && Array.isArray(p.people) && p.people.length > 0 && p.people.every((x) => typeof x?.name === 'string' && !!x.look); };
const isSeries = (v: unknown): v is Series => {
  const s = v as Series;
  return !!s && typeof s.id === 'string' && typeof s.rule === 'string' && Array.isArray(s.cast) && Array.isArray(s.episodes) && !!s.hero?.look
    && s.cast.every((c) => typeof c?.id === 'string' && typeof c.name === 'string' && !!c.look) && s.episodes.every((e) => typeof e?.script === 'string' && Array.isArray(e.featured) && (e.play === undefined || isPlay(e.play)));
};

export function loadSeries(): Series[] {
  const all = load(KEYS.series, (v): v is unknown[] => Array.isArray(v), []);
  return all.filter(isSeries);
}

/** Saves every series. When there is no room left, the oldest pictures go first; the stories stay. */
export function saveSeries(list: Series[]): boolean {
  if (write(KEYS.series, JSON.stringify(list))) return true;
  const slim = structuredClone(list);
  const pictures = slim.flatMap((s) => s.episodes).filter((e) => e.thumb).sort((a, b) => a.made - b.made);
  while (pictures.length) {
    pictures.splice(0, Math.max(1, Math.ceil(pictures.length / 3))).forEach((e) => { delete e.thumb; });
    if (write(KEYS.series, JSON.stringify(slim))) return true;
  }
  warned('This browser has no room left to save your series. Copy your scripts, or free some space.');
  return false;
}

export const loadHistory = () => load<Idea[]>(KEYS.history, (v): v is Idea[] => Array.isArray(v) && v.every((x) => typeof x?.premise === 'string' && typeof x?.format === 'string'), []);
export const saveHistory = (h: Idea[]) => write(KEYS.history, JSON.stringify(h.slice(-60)));
export const loadDraft = () => load<Draft | null>(KEYS.draft, (v): v is Draft => !!v && typeof (v as Draft).script === 'string' && ((v as Draft).play === undefined || isPlay((v as Draft).play)), null);
export const saveDraft = (d: Draft) => write(KEYS.draft, JSON.stringify(d));
