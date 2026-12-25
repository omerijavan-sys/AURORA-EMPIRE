// Web push for Aurora Chat. Uses the same server key and subscription table as Primegram,
// so the server's notify_push reaches this browser too.
import { backend } from "./backend";
import { t } from "./i18n";

const VAPID_PUBLIC_KEY = "BHcpwgIsVwQyNfCUzW-7EZ6wTuXE0WeYbsEOEuXuRvkSdpbrSzpvtQVRPNfJu4cxK1BecJACJzWs40AAh6y4ZKA";

const toKey = (b64: string) => {
  const pad = "=".repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
};

// The Android app has no web push; it hands the page a Firebase token instead.
interface NativePush {
  allowed(): boolean;
  register(): void;
}
const native = () => (typeof window === "undefined" ? undefined : (window as { AuroraPushNative?: NativePush }).AuroraPushNative);
const TOKEN = "nuron-push-token";

function nativeToken(bridge: NativePush): Promise<string> {
  return new Promise((resolve, reject) => {
    const give = window as { __nuronPush?: (token: string | null, error: string | null) => void };
    const timer = setTimeout(() => reject(new Error(t("Couldn't register this device for notifications."))), 20_000);
    give.__nuronPush = (token) => {
      clearTimeout(timer);
      if (token) resolve(token);
      else reject(new Error(t("Couldn't register this device for notifications.")));
    };
    bridge.register();
  });
}

/** Tokens change now and then, so an app with notifications on saves its current one at every start. */
export async function refreshNativePush(): Promise<void> {
  const bridge = native();
  if (!bridge || !localStorage.getItem(TOKEN)) return;
  const token = await nativeToken(bridge);
  await backend.saveNativePush(token);
  localStorage.setItem(TOKEN, token);
}

export const pushSupported = () => typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

export function registerWorker(): void {
  if (!("serviceWorker" in navigator)) return;
  void navigator.serviceWorker.register("/chat/sw.js", { scope: "/chat/" }).catch(() => undefined);
}

export type PushState = "on" | "off" | "blocked" | "unsupported";

export async function pushState(): Promise<PushState> {
  const bridge = native();
  if (bridge) return localStorage.getItem(TOKEN) && bridge.allowed() ? "on" : "off";
  if (!pushSupported()) return "unsupported";
  if (Notification.permission === "denied") return "blocked";
  if (Notification.permission !== "granted") return "off";
  const reg = await navigator.serviceWorker.getRegistration("/chat/");
  return (await reg?.pushManager.getSubscription()) ? "on" : "off";
}

export async function enablePush(): Promise<void> {
  const bridge = native();
  if (bridge) {
    const token = await nativeToken(bridge);
    if (!bridge.allowed()) throw new Error(t("Allow notifications for Nuron in your phone's settings."));
    await backend.saveNativePush(token);
    localStorage.setItem(TOKEN, token);
    return;
  }
  if (!pushSupported()) throw new Error(t("This browser can't show notifications."));
  if ((await Notification.requestPermission()) !== "granted") throw new Error(t("Allow notifications for this site in your browser settings."));
  registerWorker();
  const reg = await navigator.serviceWorker.ready;
  const want = toKey(VAPID_PUBLIC_KEY);
  let sub = await reg.pushManager.getSubscription();
  const have = sub?.options?.applicationServerKey ? new Uint8Array(sub.options.applicationServerKey) : null;
  if (sub && have && (have.length !== want.length || have.some((b, i) => b !== want[i]))) {
    await sub.unsubscribe().catch(() => undefined);
    sub = null;
  }
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: want });
  const j = sub.toJSON();
  if (!j.endpoint || !j.keys?.p256dh || !j.keys?.auth) throw new Error(t("Couldn't register this device for notifications."));
  await backend.savePushSubscription(j.endpoint, j.keys.p256dh, j.keys.auth);
}

export async function disablePush(): Promise<void> {
  if (native()) {
    const token = localStorage.getItem(TOKEN);
    if (token) await backend.deleteNativePush(token);
    localStorage.removeItem(TOKEN);
    return;
  }
  if (!pushSupported()) return;
  const reg = await navigator.serviceWorker.getRegistration("/chat/");
  const sub = await reg?.pushManager.getSubscription();
  if (!sub) return;
  await backend.deletePushSubscription(sub.endpoint);
  await sub.unsubscribe();
}
