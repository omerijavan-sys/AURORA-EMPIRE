/** What this phone remembers. Every read and write survives storage being blocked. */

export interface Session {
  handle: string;
  /** The private key to the inbox. Anyone holding it can read the inbox. */
  key: string;
}

export function load<T>(name: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(`ac.${name}`);
    return raw === null ? fallback : (JSON.parse(raw) as T);
  } catch {
    return fallback;
  }
}

export function save(name: string, value: unknown): boolean {
  try {
    window.localStorage.setItem(`ac.${name}`, JSON.stringify(value));
    window.dispatchEvent(new Event("ac:storage"));
    return true;
  } catch {
    return false;
  }
}

export function forget(name: string): void {
  try {
    window.localStorage.removeItem(`ac.${name}`);
    window.dispatchEvent(new Event("ac:storage"));
  } catch {
    /* nothing to remove */
  }
}

let memoryDevice = "";

/** A random id for this phone. It is not linked to a name or number. */
export function deviceId(): string {
  const saved = load<string>("device", "") || memoryDevice;
  if (saved) return saved;
  // getRandomValues, unlike randomUUID, also works over plain http on a local network.
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  memoryDevice = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  save("device", memoryDevice);
  return memoryDevice;
}

export const getSession = () => load<Session | null>("session", null);

/** Remembers who invited this visitor, from ?ref= or the page they landed on. */
export function rememberRef(handle: string | null | undefined): void {
  if (handle && /^[A-Za-z0-9_]{3,20}$/.test(handle) && !getSession()) save("ref", handle);
}
