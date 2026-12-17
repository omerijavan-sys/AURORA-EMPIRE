import { Loader2, Lock } from "lucide-react";
import { useEffect, useState } from "react";
import { useApp } from "../lib/store";
import { IN_APP, sb, signInWithPrimegram } from "../lib/supabase";
import { Sheet } from "./ui";

const GoogleMark = () => (
  <svg viewBox="0 0 48 48" width="18" height="18" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>
);

/** Sign in with a Primegram account: Google (through Primegram's own sign-in page) or email and password. */
export function AuthSheet() {
  const { authOpen, setAuthOpen, toast } = useApp();
  const [mode, setMode] = useState<"in" | "up" | "reset">("in");
  const [email, setEmail] = useState(""); const [pw, setPw] = useState(""); const [name, setName] = useState("");
  const [busy, setBusy] = useState(false); const [err, setErr] = useState(""); const [note, setNote] = useState("");
  useEffect(() => { // coming back with the browser's Back button from Primegram's page
    const back = (e: PageTransitionEvent) => { if (e.persisted) setBusy(false); };
    window.addEventListener("pageshow", back); return () => window.removeEventListener("pageshow", back);
  }, []);
  const go = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setErr(""); setNote("");
    try {
      if (mode === "reset") {
        const { error } = await sb.auth.resetPasswordForEmail(email.trim(), { redirectTo: "https://primegramx.co.ke/reset-password" });
        if (error) setErr(error.message); else setNote("If that email has a Primegram account, a reset link is on its way.");
        return;
      }
      const r = mode === "in" ? await sb.auth.signInWithPassword({ email: email.trim(), password: pw })
        : await sb.auth.signUp({ email: email.trim(), password: pw, options: { data: { display_name: name, username: name.toLowerCase().replace(/[^a-z0-9_]/g, "").slice(0, 20) || undefined } } });
      if (r.error) { setErr(r.error.message.includes("Invalid login") ? "Wrong email or password." : r.error.message); return; }
      if (mode === "up" && !r.data.session) { toast("Check your email to confirm your account"); setAuthOpen(false); return; }
      try { localStorage.removeItem("hypecraft-signed-out"); } catch { /* private mode */ }
      toast("Welcome to HypeCraft ✦"); setAuthOpen(false);
    } catch { setErr("You're offline. Check your connection and try again."); }
    finally { setBusy(false); }
  };
  const swap = (m: typeof mode) => { setMode(m); setErr(""); setNote(""); };
  return (
    <Sheet open={authOpen} onClose={() => setAuthOpen(false)} title={mode === "in" ? "Sign in" : mode === "up" ? "Create your account" : "Reset password"}>
      <p className="mb-5 text-sm text-white/55">Use your <b className="text-white/85">Primegram</b> account — it's the same login. Your money is protected by escrow on every order.</p>
      {mode !== "reset" && <>
        <button type="button" onClick={() => { setBusy(true); Promise.resolve(signInWithPrimegram()).catch(() => setBusy(false)); }} disabled={busy}
          className="flex w-full items-center justify-center gap-2 rounded-full bg-white px-4 py-3.5 text-[15px] font-semibold text-black transition hover:bg-white/90 disabled:opacity-60">
          <GoogleMark /> Continue with Google
        </button>
        <p className="mt-2 text-center text-[11.5px] text-white/45">Through Primegram's secure sign-in{IN_APP ? ", in your browser. You'll come straight back here." : "."}</p>
        <div className="my-4 flex items-center gap-3 text-xs text-white/35"><span className="h-px flex-1 bg-white/10" />or with email<span className="h-px flex-1 bg-white/10" /></div>
      </>}
      <form onSubmit={go} className="space-y-3">
        {mode === "up" && <input className="input" placeholder="Your name" value={name} onChange={(e) => setName(e.target.value)} required maxLength={40} />}
        <input className="input" type="email" autoComplete="email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        {mode !== "reset" && <input className="input" type="password" autoComplete={mode === "in" ? "current-password" : "new-password"} placeholder="Password" minLength={6} value={pw} onChange={(e) => setPw(e.target.value)} required />}
        {err && <p role="alert" className="text-sm text-rose-300">{err}</p>}
        {note && <p role="status" className="text-sm text-emerald-300">{note}</p>}
        <button className="btn-led w-full" disabled={busy}>{busy ? <Loader2 className="animate-spin" size={18} /> : <Lock size={16} />} {mode === "in" ? "Sign in" : mode === "up" ? "Create account" : "Send reset link"}</button>
      </form>
      <div className="mt-4 flex flex-wrap justify-center gap-x-4 gap-y-1 text-sm text-white/60">
        {mode !== "in" && <button className="hover:text-white" onClick={() => swap("in")}>Sign in</button>}
        {mode !== "up" && <button className="hover:text-white" onClick={() => swap("up")}>New here? Create an account</button>}
        {mode === "in" && <button className="hover:text-white" onClick={() => swap("reset")}>Forgot password?</button>}
      </div>
    </Sheet>
  );
}
