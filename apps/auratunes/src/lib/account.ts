/**
 * Sign in with Primegram, the same way as Aurora AI and Prime Store:
 * the app makes a secret (verifier), sends only its hash (challenge) to Primegram, and Primegram sends back a
 * one-time code that is useless without the secret. The code and the secret are traded for an AuraTunes key,
 * which opens nothing but AuraTunes' own functions. The key is kept in this browser (or the Android app).
 */
import { CONNECT, HOME, SITE, rpc } from "./backend";

export interface Profile {
  username: string | null;
  display_name: string | null;
  avatar_url: string | null;
  is_verified: boolean;
}
export interface Account {
  token: string;
  profile: Profile;
  expires_at: string;
}

const ACCOUNT = "auratunes:account";
const SIGNIN = "auratunes:signin";
const SAVED = "auratunes:saved";
const WAIT = 20 * 60 * 1000;
/** Primegram answers on the web at HOME#signin&…; the Android app is handed the same answer by MainActivity. */
const ANSWER = "#signin&";
/** Set when someone presses Sign in on another copy of the site, so the sign-in starts on HOME. */
const START = "#start-signin";

const read = <T,>(key: string, fallback: T): T => {
  try {
    const v = localStorage.getItem(key);
    return v === null ? fallback : (JSON.parse(v) as T);
  } catch {
    return fallback;
  }
};
const write = (key: string, value: unknown) => {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* private browsing */
  }
};

const text = (v: unknown, max: number) => (typeof v === "string" && v.length <= max ? v : null);

/** Only keeps what the app needs, and only a key that still works. */
export function validAccount(raw: unknown): Account | null {
  if (!raw || typeof raw !== "object") return null;
  const a = raw as Record<string, unknown>;
  const p = (a.profile ?? {}) as Record<string, unknown>;
  if (typeof a.token !== "string" || !a.token || a.token.length > 100 || typeof a.expires_at !== "string") return null;
  if (!(Date.parse(a.expires_at) > Date.now()) || !a.profile || typeof a.profile !== "object") return null;
  const avatar = text(p.avatar_url, 500);
  return {
    token: a.token,
    expires_at: a.expires_at,
    profile: {
      username: text(p.username, 60),
      display_name: text(p.display_name, 80),
      avatar_url: avatar && /^https:\/\//.test(avatar) ? avatar : null,
      is_verified: p.is_verified === true,
    },
  };
}

export const loadAccount = () => validAccount(read(ACCOUNT, null));
export const storeAccount = (a: Account | null) => write(ACCOUNT, a);
export const loadLocalSaved = (): string[] => {
  const got = read<unknown>(SAVED, []);
  return Array.isArray(got) ? got.filter((x): x is string => typeof x === "string" && /^[a-z0-9-]{3,60}$/.test(x)).slice(0, 2000) : [];
};
export const storeLocalSaved = (ids: string[]) => write(SAVED, ids.length ? ids : null);

export const nameOf = (p: Profile) => p.display_name || p.username || "Primegram member";

/** Inside the AuraTunes Android app (MainActivity adds this to the user agent). */
export const inAndroidApp = () => typeof navigator !== "undefined" && /AuraTunesAndroid\//.test(navigator.userAgent);

const base64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
const random = (n: number) => base64(crypto.getRandomValues(new Uint8Array(n)));

/** On Android's browser, open the sign-in in the Primegram app when it is installed. Inside apps, the plain page. */
function connectLink(params: URLSearchParams) {
  const plain = `${CONNECT}?${params}`;
  const ua = navigator.userAgent;
  if (!/Android/i.test(ua) || /;\s*wv\)/.test(ua) || inAndroidApp()) return plain;
  return `intent://primegramx.co.ke/connect?${params}#Intent;scheme=https;package=com.primegram.app;S.browser_fallback_url=${encodeURIComponent(plain)};end`;
}

/** Sends the person to Primegram. Returns a message when it can't. */
export async function startSignIn(): Promise<string | null> {
  const android = inAndroidApp();
  // Primegram only answers on HOME, so a sign-in started on another copy of the site (auroraprime.co.ke, a preview)
  // moves there first: the secret has to be kept where the answer arrives.
  if (!android && location.origin !== SITE) {
    location.assign(HOME + START);
    return null;
  }
  try {
    const verifier = random(32);
    const state = random(16);
    const challenge = base64(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))));
    write(SIGNIN, { verifier, state, at: Date.now() });
    if (read<{ state?: string } | null>(SIGNIN, null)?.state !== state) {
      return "This browser isn’t keeping data, so it can’t sign you in. Leave private browsing and try again.";
    }
    location.assign(connectLink(new URLSearchParams({ app: "auratunes", channel: android ? "android" : "web", state, challenge })));
    return null;
  } catch {
    return "This browser is too old to sign in safely.";
  }
}

/** What the address says, once: Primegram's answer, a request to start signing in, or nothing. */
export function takeAddress(): { answer: URLSearchParams } | { start: true } | null {
  const hash = location.hash;
  if (hash.startsWith(ANSWER) || hash === START) history.replaceState(null, "", location.pathname + location.search);
  if (hash.startsWith(ANSWER)) return { answer: new URLSearchParams(hash.slice(ANSWER.length)) };
  if (hash === START && location.origin === SITE) return { start: true };
  return null;
}

/** Trades Primegram's answer for a key. */
export async function finishSignIn(answer: URLSearchParams): Promise<{ account: Account } | { problem: string }> {
  const pending = read<{ verifier?: string; state?: string; at?: number } | null>(SIGNIN, null);
  if (!pending?.verifier || answer.get("state") !== pending.state || Date.now() - (pending.at ?? 0) > WAIT) {
    return { problem: "That sign-in didn’t start here, or took too long. Press Sign in again." };
  }
  write(SIGNIN, null);
  if (answer.get("error")) return { problem: "Sign-in cancelled." };
  const got = validAccount(await rpc<unknown>("connect_exchange", { p_app: "auratunes", p_code: answer.get("code"), p_verifier: pending.verifier }));
  if (!got) return { problem: "That sign-in didn’t finish. Press Sign in again." };
  storeAccount(got);
  return { account: got };
}
