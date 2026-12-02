import { Loader2, Lock } from "lucide-react";
import { useState } from "react";
import { useApp } from "../lib/store";
import { sb } from "../lib/supabase";
import { Sheet } from "./ui";

/** Sign in with a Primegram account (same accounts), or create one. */
export function AuthSheet() {
  const { authOpen, setAuthOpen, toast } = useApp();
  const [mode, setMode] = useState<"in" | "up">("in");
  const [email, setEmail] = useState(""); const [pw, setPw] = useState(""); const [name, setName] = useState("");
  const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  const go = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setErr("");
    const r = mode === "in" ? await sb.auth.signInWithPassword({ email, password: pw })
      : await sb.auth.signUp({ email, password: pw, options: { data: { display_name: name, username: name.toLowerCase().replace(/[^a-z0-9_]/g, "").slice(0, 20) || undefined } } });
    setBusy(false);
    if (r.error) { setErr(r.error.message.includes("Invalid login") ? "Wrong email or password." : r.error.message); return; }
    if (mode === "up" && !r.data.session) { toast("Check your email to confirm your account"); setAuthOpen(false); return; }
    toast("Welcome to Aurora Market ✦"); setAuthOpen(false);
  };
  return (
    <Sheet open={authOpen} onClose={() => setAuthOpen(false)} title={mode === "in" ? "Sign in" : "Create your account"}>
      <p className="mb-5 text-sm text-white/55">Use your <b className="text-white/85">Primegram</b> account — it's the same login. Your money is protected by escrow on every order.</p>
      <form onSubmit={go} className="space-y-3">
        {mode === "up" && <input className="input" placeholder="Your name" value={name} onChange={(e) => setName(e.target.value)} required maxLength={40} />}
        <input className="input" type="email" autoComplete="email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        <input className="input" type="password" autoComplete={mode === "in" ? "current-password" : "new-password"} placeholder="Password" minLength={6} value={pw} onChange={(e) => setPw(e.target.value)} required />
        {err && <p className="text-sm text-rose-300">{err}</p>}
        <button className="btn-led w-full" disabled={busy}>{busy ? <Loader2 className="animate-spin" size={18} /> : <Lock size={16} />} {mode === "in" ? "Sign in" : "Create account"}</button>
      </form>
      <button className="mt-4 w-full text-center text-sm text-white/60 hover:text-white" onClick={() => { setMode(mode === "in" ? "up" : "in"); setErr(""); }}>
        {mode === "in" ? "New here? Create an account" : "Already on Primegram? Sign in"}</button>
    </Sheet>
  );
}
