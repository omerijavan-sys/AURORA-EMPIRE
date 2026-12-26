/**
 * The Aurora AI Android app (apps/webview-apps, "assistant": true) gives its pages window.AuroraAndroid: the phone's
 * digital-assistant window and the optional "Hey Aurora" listening with the app closed. Every call answers JSON text.
 * On the web, and in older apps without it, onAndroid() is false and nothing here does anything.
 */
type Bridge = {
  consumeAssist(): string; closeAssistant(): void; assistantReady(): void;
  getAlwaysListen(): string; setAlwaysListen(on: boolean): string;
  assistantStatus(): string; openAssistantSettings(): string; openOverlaySettings(): string; micBusy(busy: boolean): void;
};
export const androidBridge = (): Bridge | null => {
  try { const b = (window as unknown as { AuroraAndroid?: Bridge }).AuroraAndroid; return b && typeof b.consumeAssist === "function" ? b : null; } catch { return null; }
};
export const onAndroid = () => !!androidBridge();
const read = <T,>(f: () => string, fallback: T): T => { try { return JSON.parse(f()) as T; } catch { return fallback; } };

/** What opened the assistant window: pending is true once per opening; wake is what was said after "Hey Aurora". */
export const consumeAssist = () => { const b = androidBridge(); return b ? read<{ pending: boolean; wake?: string }>(() => b.consumeAssist(), { pending: false }) : { pending: false }; };
export const closeAssistant = () => { try { androidBridge()?.closeAssistant(); } catch { /* ignore */ } };
export const assistantReady = () => { try { androidBridge()?.assistantReady(); } catch { /* ignore */ } };
/** "Hey Aurora" with the app closed: on (switched on) and running (listening now). */
export const alwaysListen = () => { const b = androidBridge(); return b ? read<{ on: boolean; running: boolean }>(() => b.getAlwaysListen(), { on: false, running: false }) : null; };
export const setAlwaysListen = (on: boolean) => { const b = androidBridge(); return b ? read<{ ok: boolean; message?: string; asked?: boolean }>(() => b.setAlwaysListen(on), { ok: false, message: "Couldn't change it" }) : { ok: false, message: "Only in the Aurora AI app for Android" }; };
/** isDefault: Aurora is the phone's digital assistant; overlay: she may open over other apps when she hears you. */
export const assistantStatus = () => { const b = androidBridge(); return b ? read<{ isDefault: boolean; overlay: boolean }>(() => b.assistantStatus(), { isDefault: false, overlay: false }) : null; };
export const openAssistantSettings = () => { const b = androidBridge(); return b ? read<{ ok: boolean; message?: string }>(() => b.openAssistantSettings(), { ok: false }) : { ok: false }; };
export const openOverlaySettings = () => { const b = androidBridge(); return b ? read<{ ok: boolean }>(() => b.openOverlaySettings(), { ok: false }) : { ok: false }; };
/** Voice mode opened or closed in a page: the "Hey Aurora" listener lets go of the microphone meanwhile. */
export const micBusy = (busy: boolean) => { try { androidBridge()?.micBusy(busy); } catch { /* ignore */ } };
