import LZString from 'lz-string';

export type ModeId = 'leaked' | 'imposter' | 'ear' | 'wrapped' | 'aura';

export const MODE_IDS: ModeId[] = ['leaked', 'imposter', 'ear', 'wrapped', 'aura'];

export interface UrlSeed {
  mode: ModeId;
  /** Decoded `d` payload (LZ-string compressed JSON), or null when absent/invalid. */
  d: unknown;
  params: URLSearchParams;
}

export function encodeState(value: unknown): string {
  return LZString.compressToEncodedURIComponent(JSON.stringify(value));
}

export function decodeState<T>(raw: string | null | undefined): T | null {
  if (!raw) return null;
  try {
    const json = LZString.decompressFromEncodedURIComponent(raw);
    if (!json) return null;
    return JSON.parse(json) as T;
  } catch {
    return null;
  }
}

export function isModeId(v: string | null): v is ModeId {
  return v !== null && (MODE_IDS as string[]).includes(v);
}

/** Parse the current location into a mode + payload. Returns null if no valid `mode` param. */
export function readUrl(): UrlSeed | null {
  const params = new URLSearchParams(window.location.search);
  const mode = params.get('mode');
  if (!isModeId(mode)) return null;
  return { mode, d: decodeState<unknown>(params.get('d')), params };
}

/** Build an absolute shareable link: `?mode=...&d=...` plus optional plain params (e.g. `target`). */
export function buildLink(mode: ModeId, data?: unknown, extra?: Record<string, string>): string {
  const params = new URLSearchParams();
  params.set('mode', mode);
  if (data !== undefined) params.set('d', encodeState(data));
  if (extra) for (const [k, v] of Object.entries(extra)) params.set(k, v);
  return `${window.location.origin}${window.location.pathname}?${params.toString()}`;
}

/** Update the address bar without reloading or adding history entries. */
export function setUrl(mode: ModeId, data?: unknown, extra?: Record<string, string>): void {
  try {
    window.history.replaceState(null, '', buildLink(mode, data, extra));
  } catch {
    /* sandboxed iframes may block history changes; links still work via buildLink */
  }
}
