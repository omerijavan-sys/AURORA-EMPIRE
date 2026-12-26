import { lazy, Suspense, useEffect, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { assistantReady, closeAssistant, consumeAssist } from "@/services/assistantBridge";

// start downloading Aurora right away, in parallel with sign-in
const siriImport = import("@/components/SiriAssistant");
const SiriAssistant = lazy(() => siriImport);

/** Tells the Android app the page is drawn, so its instant native orb hands over to this one. */
const ReadySignal = () => {
  useEffect(() => { const t = setTimeout(assistantReady, 250); return () => clearTimeout(t); }, []);
  return null;
};

/**
 * /ai/assistant: the see-through window the Aurora AI Android app opens over the home screen, another app or the lock
 * screen (the phone's assistant button, or "Hey Aurora" with the app closed). Only Aurora's orb and voice, never the
 * whole app. Pages she opens go to the full app.
 */
const AssistantOverlay = () => {
  const { user, loading } = useAuth();
  const [session, setSession] = useState(0);

  useEffect(() => {
    const st = document.createElement("style");
    st.textContent = "html,body,#root{background:transparent !important;background-image:none !important}";
    document.head.appendChild(st);
    const take = (fresh: boolean) => {
      const r = consumeAssist();
      if (r.wake !== undefined) (window as unknown as { __auroraWake?: string }).__auroraWake = r.wake;
      if (fresh) setSession((n) => n + 1); // asked again while open: a new request
    };
    take(false);
    const again = () => take(true);
    window.addEventListener("auroraAssist", again);
    return () => { st.remove(); window.removeEventListener("auroraAssist", again); };
  }, []);

  const close = () => { closeAssistant(); };
  const openApp = (to: string | number) => { if (typeof to === "string") { window.location.href = `/ai${to.startsWith("/") ? to : `/${to}`}`; } };
  if (loading) return null;
  if (!user) {
    return (
      <div className="fixed inset-0 flex items-end justify-center p-4" onClick={close}>
        <ReadySignal />
        <button onClick={(e) => { e.stopPropagation(); window.location.href = "/ai/"; }} className="mb-10 rounded-3xl border border-white/15 bg-[#141228]/80 px-5 py-3 text-sm text-white backdrop-blur">Sign in to Aurora AI to talk to her</button>
      </div>
    );
  }
  return (
    <>
      <div className="fixed inset-0" onClick={close} aria-hidden />
      <Suspense fallback={null}>
        <SiriAssistant key={session} open overlay onClose={close} externalNavigate={openApp} onOpenTextChat={() => { window.location.href = "/ai/"; }} />
        <ReadySignal />
      </Suspense>
    </>
  );
};
export default AssistantOverlay;
