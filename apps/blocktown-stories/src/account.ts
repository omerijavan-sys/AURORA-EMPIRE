import { useSyncExternalStore } from 'react';
// The sign-in every Aurora page shares: Google or email, on Primegram's accounts. It puts AuroraAccount on the window.
import '../../../signin.js';
import type { PlanId, Tier } from '../shared/plans';
import { NotLetIn, arrive, arriving, leaveArrival } from './arrive';
import { read, write } from './store';

const SERVER = import.meta.env.VITE_VIDEO_ACCOUNTS_URL ?? 'https://nrtvvddlnreqskzqksss.supabase.co/functions/v1/video-app';

export interface Account {
  plan: Tier | 'admin'; admin: boolean; expires_at: string | null;
  /** Videos a day; null = no limit. */
  limit: number | null; used: number; left: number | null; resets_at: string;
  width: 720 | 1080; watermark: boolean; series: boolean; all_places: boolean; banned: boolean;
  profile: { name: string; username: string | null; avatar: string | null } | null;
  subscription: { plan: PlanId; status: 'active' | 'cancelled' | 'past_due'; card: string | null; next_payment_at: string | null } | null;
}
/** The server's permission to make one video. */
export interface Ticket { id: string; width: 720 | 1080; watermark: boolean; account: Account }

/** The server said no, and says why. The app shows plans for some of these. */
export class Refused extends Error {
  constructor(readonly code: string, message: string, readonly wait = 0) { super(message); }
}
export const wantsPlan = (e: unknown): e is Refused => e instanceof Refused && ['limit', 'plan', 'stories', 'busy'].includes(e.code);

interface State { signedIn: boolean; /** Google said yes; the key is on its way. */ arriving: boolean; account: Account | null; trouble: string }
const token = () => window.AuroraAccount.get()?.token ?? null;
let state: State = { signedIn: !!token() || arriving(), arriving: arriving(), account: null, trouble: '' };
const listeners = new Set<() => void>();
const set = (next: Partial<State>) => { state = { ...state, ...next }; listeners.forEach((f) => f()); };
export const useAccount = () => useSyncExternalStore((f) => { listeners.add(f); return () => listeners.delete(f); }, () => state);
export const currentAccount = () => state.account;

/** Takes in an answer from the website's server or the accounts server. */
export function take(data: { code?: string; error?: string; wait?: number; account?: Account; ticket?: Ticket } | null) {
  const account = data?.account ?? data?.ticket?.account;
  if (account) set({ account, trouble: '' });
  if (!data?.code) return;
  if (data.code === 'signin') expired();
  throw new Refused(data.code, data.error ?? 'That did not work.', data.wait);
}
/** Before anything is asked of a server: somebody who just came back from Google gets their key first. */
export async function settled(): Promise<void> {
  if (!arriving()) return;
  try { await arrive(); } catch (e) {
    if (!(e instanceof NotLetIn)) throw new Error('The connection dropped before you were signed in. Please try again.');
    set({ signedIn: !!token(), arriving: false });
    throw new Refused('signin', e.message || 'That sign-in did not finish. Please sign in once more.');
  }
}
/** For requests to the website's own server. */
export const headers = (): Record<string, string> => ({ ...(token() ? { authorization: `Bearer ${token()}` } : {}), 'x-device': device() });

async function ask<T = object>(action: string, body: object = {}): Promise<T> {
  await settled();
  let res: Response;
  try {
    res = await fetch(SERVER, { method: 'POST', body: JSON.stringify({ action, token: token(), ...body }), signal: AbortSignal.timeout(40_000) });
  } catch { throw new Error('No connection. Check your internet and try again.'); }
  const data = await res.json().catch(() => null);
  if (!data) throw new Error('The server did not answer. Please try again.');
  take(data);
  if (!res.ok) throw new Error(data.error ?? 'The server did not answer. Please try again.');
  return data as T;
}

let last = 0;
export async function refresh() {
  if (arriving()) {
    set({ signedIn: true, arriving: true, trouble: '' });
    try { await settled(); } catch (e) {
      if (e instanceof Refused) toast(e.message);
      else set({ arriving: false, trouble: e instanceof Error ? e.message : '' });
    }
    return; // the new key brings the account with it
  }
  if (!token()) return set({ signedIn: false, arriving: false, account: null, trouble: '' });
  last = Date.now();
  try { await ask('me'); set({ signedIn: true }); } catch (e) { if (!state.account && token()) set({ signedIn: true, trouble: (e as Error).message }); }
}
/** How long a finished export took, so the server's log shows export speed. Nothing about the person or the story. */
export interface Timing {
  /** From pressing Export to the file. */ seconds: number; frames: number; width: number;
  /** Worker, page, or filmed in real time. */ where: 'worker' | 'page' | 'live';
  /** Made while the preview played. */ ahead: boolean; /** The browser draws without the graphics card. */ software: boolean; phone: boolean;
}
/** Tells the server how an export ended. Says whether a failed one was given back. */
export const report = (id: string, ok: boolean, error?: string, timing?: Timing) => ask<{ refunded: boolean }>('report', { id, ok, error, timing }).then((r) => r.refunded, () => false);
export const checkout = (plan: PlanId, method: 'mpesa' | 'card') => ask<{ url: string }>('checkout', { plan, method, site: location.origin });
export const verify = (reference: string, cancelled: boolean) => ask<{ status: 'paid' | 'pending' | 'failed' | 'cancelled' | 'unknown'; plan?: string }>('verify', { reference, cancelled });
export const cancelRenewal = () => ask('cancel');
export interface History { videos: Array<{ title: string; part: number | null; status: string; refunded: boolean; created_at: string }>; payments: Array<{ reference: string; amount: number; plan: string; status: string; channel: string | null; created_at: string }> }
export const history = () => ask<History>('history');
export const admin = <T>(what: string, args: object = {}) => ask<T>('admin', { what, args });

/** BlockTown Stories for Android: Google does not let people sign in inside apps, so version 1.2 does it in the phone's browser. */
export const androidApp = Number(navigator.userAgent.match(/BlockTownAndroid\/(\d+\.\d+)/)?.[1] ?? 0);
const NEXT = 'blocktown-next';
export function signIn(next = '') {
  write(NEXT, next);
  if (androidApp >= 1.2) location.assign('https://auroraprime.co.ke/ai/signin/?return=blocktown-app&from=https%3A%2F%2Fauroraprime.co.ke&go=google');
  else if (androidApp) window.AuroraAccount.signIn('blocktown');
  else void window.AuroraAccount.google('blocktown', toast);
}
export const signInByEmail = () => window.AuroraAccount.signIn('blocktown');
export const signOut = () => { leaveArrival(); void window.AuroraAccount.signOut(); };
/** The page somebody was on before they signed in. */
export function nextPage(): string { const next = read(NEXT) ?? ''; if (next) write(NEXT, ''); return next; }
function expired() {
  if (!token()) return;
  signOut();
  toast('Please sign in again.');
}

window.AuroraAccount.onChange((a) => { set({ signedIn: !!a, arriving: false, account: null, trouble: '' }); if (a) void refresh(); });
// Back from paying in another app or browser, or the next morning.
document.addEventListener('visibilitychange', () => { if (!document.hidden && token() && Date.now() - last > 8000) void refresh(); });
setInterval(() => { if (state.account && Date.parse(state.account.resets_at) < Date.now() && Date.now() - last > 60_000) void refresh(); }, 30_000);

/** Roughly which phone this is. The server only uses it, hashed together with the network, so many free accounts on one phone share a limit. */
let phone = '';
function device(): string {
  if (phone) return phone;
  let gpu = '';
  try {
    const gl = document.createElement('canvas').getContext('webgl');
    gpu = String(gl?.getParameter(gl.getExtension('WEBGL_debug_renderer_info')?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER) ?? '');
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
  } catch { /* no graphics */ }
  phone = [navigator.userAgent, `${Math.max(screen.width, screen.height)}x${Math.min(screen.width, screen.height)}`, devicePixelRatio, navigator.hardwareConcurrency, Intl.DateTimeFormat().resolvedOptions().timeZone, gpu].join('|').replace(/[^\x20-\x7e]/g, '').slice(0, 300);
  return phone;
}

// Short messages at the bottom of the screen.
export interface Toast { id: number; text: string }
let toasts: Toast[] = [];
const watchers = new Set<() => void>();
const show = (next: Toast[]) => { toasts = next; watchers.forEach((f) => f()); };
export const dismiss = (id: number) => show(toasts.filter((t) => t.id !== id));
export function toast(text: string) {
  const id = Date.now() + Math.random();
  show([...toasts.filter((t) => t.text !== text), { id, text }].slice(-3));
  setTimeout(() => dismiss(id), 6000);
}
export const useToasts = () => useSyncExternalStore((f) => { watchers.add(f); return () => watchers.delete(f); }, () => toasts);
