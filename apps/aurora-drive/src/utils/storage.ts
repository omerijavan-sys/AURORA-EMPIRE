import type { Mount } from './motion';
import type { Unit } from './units';

const PB_KEY = 'aurora-drive:pb:v1';
const SETTINGS_KEY = 'aurora-drive:settings:v1';

export type PBs = Partial<Record<'30' | '60' | '100', number>>;
export interface Settings {
  unit: Unit;
  theme: string;
  voice: boolean;
  mount: Mount;
}
export const DEFAULT_SETTINGS: Settings = { unit: 'kmh', theme: 'crimson', voice: true, mount: 'upright' };

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? { ...fallback, ...(JSON.parse(raw) as object) } : fallback;
  } catch {
    return fallback;
  }
}
function write(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage unavailable (private mode): bests just won't persist */
  }
}

export const loadPBs = (): PBs => read<PBs>(PB_KEY, {});
export const savePBs = (pbs: PBs): void => write(PB_KEY, pbs);
export const loadSettings = (): Settings => read<Settings>(SETTINGS_KEY, DEFAULT_SETTINGS);
export const saveSettings = (s: Settings): void => write(SETTINGS_KEY, s);
