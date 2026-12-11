import { useState, type FormEvent } from "react";
import { Loader2, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import AuroraAura from "@/components/AuroraAura";

type View = "in" | "up" | "reset";
const here = () => `${location.origin}/ai/`;
// Google refuses to sign in inside the Android app's web view, so there it finishes in the browser and comes back at
// auroraai://auth#tokens, which the app opens as /ai/#tokens.
const inApp = () => /AuroraAIAndroid\//.test(navigator.userAgent);

/** Sign in with the Primegram X account: the same accounts, the same Aurora. */
const SignIn = ({ onClose, reason }: { onClose?: () => void; reason?: string } = {}) => {
  const [view, setView] = useState<View>("in");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [note, setNote] = useState("");

  const google = async () => {
    setProblem(""); setBusy(true);
    const { error } = await supabase.auth.signInWithOAuth({ provider: "google", options: { redirectTo: inApp() ? "auroraai://auth" : here() } });
    if (error) { setProblem(error.message); setBusy(false); }
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setProblem(""); setNote(""); setBusy(true);
    try {
      if (view === "in") {
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        if (error) setProblem(error.message === "Invalid login credentials" ? "That email and password don’t match a Primegram account." : error.message);
      } else if (view === "up") {
        const { data, error } = await supabase.auth.signUp({ email: email.trim(), password, options: { emailRedirectTo: here(), data: { full_name: name.trim() } } });
        if (error) setProblem(error.message);
        else if (!data.session) setNote("Check your email to confirm your account, then sign in.");
      } else {
        const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: "https://primegramx.co.ke/reset-password" });
        if (error) setProblem(error.message); else setNote("If that email has a Primegram account, a reset link is on its way.");
      }
    } catch { setProblem("That didn’t go through. Check your connection and try again."); }
    finally { setBusy(false); }
  };

  const field = "w-full rounded-2xl border border-white/15 bg-white/10 px-4 py-3 text-sm text-white outline-none placeholder:text-white/40 focus:border-cyan-300/70";
  return (
    <div className="fixed inset-0 z-[100] overflow-y-auto bg-[#07061a] text-white">
      {onClose && <button onClick={onClose} aria-label="Close" className="safe-area-top fixed right-3 top-3 z-20 flex h-9 w-9 items-center justify-center rounded-full bg-white/10"><X className="h-4 w-4" /></button>}
      <div className="pointer-events-none fixed inset-0 bg-[radial-gradient(ellipse_at_top,rgba(124,58,237,0.35),transparent_60%),radial-gradient(ellipse_at_bottom_right,rgba(6,182,212,0.22),transparent_55%)]" />
      <main className="safe-area-top relative z-10 mx-auto flex min-h-full max-w-sm flex-col items-center justify-center gap-5 px-6 py-10 text-center">
        <AuroraAura size={170} />
        <h1 className="bg-gradient-to-r from-cyan-300 via-violet-300 to-fuchsia-300 bg-clip-text text-2xl font-black tracking-[0.35em] text-transparent">AURORA</h1>
        <p className="text-sm text-white/70">{reason || "Uliza chochote. Ask anything. Sign in with your Primegram X account to save your chats and use everything Aurora can do."}</p>

        {view !== "reset" && (
          <button onClick={() => void google()} disabled={busy} className="flex w-full items-center justify-center gap-2 rounded-full bg-white px-4 py-3 text-sm font-semibold text-black disabled:opacity-60">
            <svg viewBox="0 0 48 48" width="18" height="18" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>
            Continue with Google
          </button>
        )}

        <form onSubmit={(e) => void submit(e)} className="flex w-full flex-col gap-3">
          {view === "up" && <input className={field} value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" autoComplete="name" required />}
          <input className={field} type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email" autoComplete="email" required />
          {view !== "reset" && <input className={field} type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Password" autoComplete={view === "up" ? "new-password" : "current-password"} minLength={6} required />}
          <button type="submit" disabled={busy} className="flex items-center justify-center gap-2 rounded-full bg-gradient-to-r from-cyan-400 to-fuchsia-500 px-4 py-3 text-sm font-bold text-black disabled:opacity-60">
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            {view === "in" ? "Sign in" : view === "up" ? "Create account" : "Send reset link"}
          </button>
        </form>
        {problem && <p role="alert" className="text-sm text-rose-300">{problem}</p>}
        {note && <p role="status" className="text-sm text-emerald-300">{note}</p>}

        <div className="flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs text-white/60">
          {view !== "in" && <button onClick={() => { setView("in"); setProblem(""); setNote(""); }} className="underline">Sign in</button>}
          {view !== "up" && <button onClick={() => { setView("up"); setProblem(""); setNote(""); }} className="underline">New to Primegram? Create an account</button>}
          {view !== "reset" && <button onClick={() => { setView("reset"); setProblem(""); setNote(""); }} className="underline">Forgot password?</button>}
        </div>
        <p className="text-[11px] leading-relaxed text-white/40">Aurora AI uses your Primegram X account. Your questions go to Primegram’s servers and the AI services that answer them. <a className="underline" href="https://primegramx.co.ke/privacy">Privacy</a></p>
      </main>
    </div>
  );
};
export default SignIn;
