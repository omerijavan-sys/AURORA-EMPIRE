// App lock: a PIN kept only on this device, as a salted PBKDF2 hash. It keeps someone holding your unlocked
// phone out of Nuron; it isn't encryption of what's stored.
const KEY = "nuron-lock";
export interface Lock {
  salt: string;
  hash: string;
  /** Lock again after the app has been in the background this long, in seconds. */
  after: number;
}

const b64 = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b)));

export async function pinHash(pin: string, salt: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(pin), "PBKDF2", false, ["deriveBits"]);
  return b64(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: new TextEncoder().encode(salt), iterations: 210_000 }, key, 256));
}

export function getLock(): Lock | null {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "null") as Lock | null;
  } catch {
    return null;
  }
}

export async function setLock(pin: string, after: number): Promise<void> {
  const salt = b64(crypto.getRandomValues(new Uint8Array(16)));
  localStorage.setItem(KEY, JSON.stringify({ salt, hash: await pinHash(pin, salt), after }));
}

export const clearLock = () => localStorage.removeItem(KEY);

export async function checkPin(pin: string): Promise<boolean> {
  const l = getLock();
  return !!l && (await pinHash(pin, l.salt)) === l.hash;
}
