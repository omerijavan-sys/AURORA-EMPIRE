import { initializeApp, getApps, getApp } from "firebase/app";
import {
  getAuth, createUserWithEmailAndPassword, signInWithEmailAndPassword, sendEmailVerification, type User, type Auth,
} from "firebase/auth";

const SUPABASE_URL = "https://nrtvvddlnreqskzqksss.supabase.co";
const ANON = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im5ydHZ2ZGRsbnJlcXNrenFrc3NzIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU2NDU5MzUsImV4cCI6MjExMTIyMTkzNX0.Z6MFpPUTTnoL_hRrHXL6rnyZqogyrz7YNLPTiwof9tA";

const cfg = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY as string,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN as string,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID as string,
  appId: import.meta.env.VITE_FIREBASE_APP_ID as string,
};
export const configured = Boolean(cfg.apiKey && cfg.authDomain && cfg.projectId && cfg.appId);

export class VerifyError extends Error { billing = false; }
const M: Record<string, string> = {
  "auth/invalid-email": "That email address doesn't look right.",
  "auth/weak-password": "Pick a password with at least 6 characters.",
  "auth/wrong-password": "That email already has a verification login; the password doesn't match.",
  "auth/invalid-credential": "That email already has a verification login; the password doesn't match.",
  "auth/too-many-requests": "Too many tries. Please wait a few minutes.",
  "auth/invalid-phone-number": "That phone number doesn't look right.",
  "auth/invalid-verification-code": "That code isn't right. Check it and try again.",
  "auth/code-expired": "That code has expired. Send a new one.",
  "auth/captcha-check-failed": "Security check failed. Refresh and try again.",
  "auth/credential-already-in-use": "That phone number is already linked to another verification login.",
  "auth/provider-already-linked": "A phone number is already linked. Refresh and check your status.",
  "auth/operation-not-allowed": "Firebase refused this. Phone sign-in must be Enabled, and the country (Kenya +254) must be allowed under Authentication → Settings → SMS region policy.",
  "auth/unauthorized-domain": "This site isn't authorised in Firebase yet.",
  "auth/network-request-failed": "No connection. Check your internet and try again.",
  "auth/billing-not-enabled": "Live SMS codes need Firebase's Blaze plan. A Firebase test number still works.",
};
export const friendly = (e: unknown): VerifyError => {
  if (e instanceof VerifyError) return e;
  const code = (e as { code?: string })?.code || "";
  const billing = code === "auth/billing-not-enabled" || /billing[-_ ]not[-_ ]enabled/i.test(String((e as Error)?.message));
  const base = M[billing ? "auth/billing-not-enabled" : code] || (e as Error)?.message || "Something went wrong. Try again.";
  const err = new VerifyError(code && !base.includes(code) ? `${base} (${code})` : base);
  err.billing = billing;
  return err;
};

let auth: Auth | null = null;
const fb = (): Auth => {
  if (!configured) throw new VerifyError("Verification isn't switched on yet.");
  if (!auth) auth = getAuth(getApps().length ? getApp() : initializeApp(cfg));
  return auth;
};

/** The signed-in Aurora Chat (= Primegram) session, kept by the app in localStorage. */
export const session = (): { access_token: string } | null => {
  try { const s = JSON.parse(localStorage.getItem("aurora-chat-auth") || "null"); return s?.access_token ? s : null; } catch { return null; }
};
export const signedIn = () => !!session();

export async function sbFetch(path: string, init: RequestInit = {}) {
  const s = session();
  if (!s) throw new VerifyError("Please sign in first.");
  return fetch(`${SUPABASE_URL}${path}`, { ...init, headers: { apikey: ANON, Authorization: `Bearer ${s.access_token}`, "Content-Type": "application/json", ...(init.headers || {}) } });
}

/** What Primegram already knows about this account. */
export async function loadStatus(): Promise<{ email: boolean; phone: boolean }> {
  const s = session();
  if (!s) return { email: false, phone: false };
  try {
    const uid = JSON.parse(atob(s.access_token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))).sub;
    const r = await sbFetch(`/rest/v1/profiles?select=email_verified,phone_verified&user_id=eq.${uid}`);
    const [row] = await r.json();
    return { email: !!row?.email_verified, phone: !!row?.phone_verified };
  } catch { return { email: false, phone: false }; }
}

/** The server checks Firebase's signed token itself, then records the result. */
async function sync(user: User) {
  const idToken = await user.getIdToken(true);
  const r = await sbFetch("/functions/v1/firebase-verify-sync", { method: "POST", body: JSON.stringify({ idToken }) });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new VerifyError(body.error || "Could not save your verification.");
  return body as { emailVerified: boolean; phoneVerified: boolean; phone: string | null };
}

export async function sendEmailLink(email: string, password: string): Promise<boolean> {
  const a = fb();
  try {
    let user: User;
    try { user = (await createUserWithEmailAndPassword(a, email, password)).user; }
    catch (e) {
      if ((e as { code?: string }).code !== "auth/email-already-in-use") throw e;
      user = (await signInWithEmailAndPassword(a, email, password)).user;
    }
    if (user.emailVerified) { await sync(user); return true; }
    await sendEmailVerification(user);
    return false;
  } catch (e) { throw friendly(e); }
}

export async function checkEmail(): Promise<boolean> {
  const u = fb().currentUser;
  if (!u) throw new VerifyError("Send the verification link first.");
  try { await u.reload(); if (!u.emailVerified) return false; await sync(u); return true; } catch (e) { throw friendly(e); }
}

export const formatPhone = (dial: string, local: string) => {
  const d = local.replace(/[^\d+]/g, "");
  return d.startsWith("+") ? d : `${dial}${d.replace(/^0+/, "")}`;
};

/** Free WhatsApp phone check: the person sends us a 6-digit code from their own number (no SMS is sent). */
const rnd = () => Array.from(crypto.getRandomValues(new Uint8Array(16))).map((b) => b.toString(16).padStart(2, "0")).join("");
let wa: { id: string; nonce: string } | null = null;

async function waCall(body: Record<string, unknown>) {
  const r = await sbFetch("/functions/v1/wa-link", { method: "POST", body: JSON.stringify(body) });
  const out = await r.json().catch(() => ({}));
  if (!r.ok) throw new VerifyError(out.error || "Something went wrong. Try again.");
  return out as Record<string, unknown>;
}

export async function startWhatsApp(e164: string): Promise<{ code: string; link: string }> {
  if (!/^\+[1-9]\d{7,14}$/.test(e164)) throw new VerifyError(M["auth/invalid-phone-number"]);
  const nonce = rnd();
  const out = await waCall({ action: "start", phone: e164, nonce });
  wa = { id: String(out.id), nonce };
  return { code: String(out.code), link: String(out.link) };
}

/** pending | verified | expired | used. When WhatsApp has the message, this also saves it to the account. */
export async function checkWhatsApp(): Promise<{ status: string; phone?: string }> {
  if (!wa) throw new VerifyError("Start the check first.");
  const { status } = (await waCall({ action: "check", id: wa.id, nonce: wa.nonce })) as { status: string };
  if (status !== "verified") return { status };
  const done = await waCall({ action: "complete", id: wa.id, nonce: wa.nonce });
  wa = null;
  return { status: "verified", phone: String(done.phone || "") };
}
export const cancelWhatsApp = () => { wa = null; };

export const myId = (): string | null => {
  const s = session();
  if (!s) return null;
  try { return JSON.parse(atob(s.access_token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))).sub; } catch { return null; }
};
export { SUPABASE_URL };
