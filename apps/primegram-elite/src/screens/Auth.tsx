import { useState } from "preact/hooks";
import { supabase } from "../lib/supabase";
import { setGuest } from "../lib/session";
import { go } from "../lib/router";
import { toast, errorText } from "../lib/ui";

type Mode = "signin" | "signup" | "verify" | "reset" | "reset-code";

// The same rules Primegram X uses, so accounts made here work there too.
const passwordProblem = (p: string) =>
  p.length < 8 ? "Use at least 8 characters" :
  !/[A-Z]/.test(p) ? "Add a capital letter" :
  !/[a-z]/.test(p) ? "Add a small letter" :
  !/[0-9]/.test(p) ? "Add a number" :
  !/[!@#$%^&*(),.?":{}|<>]/.test(p) ? "Add a symbol such as ! or @" : null;
const cleanName = (n: string) => n.replace(/[^a-zA-Z\s'-]/g, "").trim().slice(0, 100);
const SITE = "https://primegramx.co.ke/";

export default function Auth() {
  const [mode, setMode] = useState<Mode>("signin");
  const [by, setBy] = useState<"email" | "phone">("email");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [nickname, setNickname] = useState("");
  const [gender, setGender] = useState("");
  const [dob, setDob] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);

  const mail = email.toLowerCase().trim();
  // Kenyan numbers by default: 07… or 01… becomes +2547… / +2541…
  const tel = (() => { const d = phone.replace(/[^0-9+]/g, ""); return d.startsWith("+") ? d : d.startsWith("0") ? `+254${d.slice(1)}` : `+${d}`; })();

  const run = async (f: () => Promise<void>) => { setBusy(true); try { await f(); } catch (e) { toast(errorText(e)); } finally { setBusy(false); } };
  const done = () => { setGuest(false); go("feed"); };

  const signIn = (e: Event) => { e.preventDefault(); void run(async () => {
    const { error } = by === "email"
      ? await supabase.auth.signInWithPassword({ email: mail, password })
      : await supabase.auth.signInWithPassword({ phone: tel, password });
    if (error) throw error;
    done();
  }); };

  const signUp = (e: Event) => { e.preventDefault(); void run(async () => {
    const problem = passwordProblem(password);
    if (problem) return toast(problem);
    if (cleanName(name).length < 2) return toast("Enter your name");
    if (cleanName(nickname).length < 2) return toast("Enter a nickname");
    if (!gender) return toast("Choose your gender");
    if (!dob || new Date(`${dob}T00:00:00Z`) > new Date()) return toast("Enter your date of birth");
    const { data, error } = await supabase.auth.signUp({
      email: mail, password,
      options: { data: { full_name: cleanName(name), nickname: cleanName(nickname), gender, date_of_birth: dob }, emailRedirectTo: SITE },
    });
    if (error) throw error;
    if (data.session) return done();
    setCode(""); setMode("verify"); toast("We sent a code to your email");
  }); };

  const verify = (e: Event) => { e.preventDefault(); void run(async () => {
    const { error } = await supabase.auth.verifyOtp({ email: mail, token: code.trim(), type: "signup" });
    if (error) throw error;
    done();
  }); };

  const sendReset = (e: Event) => { e.preventDefault(); void run(async () => {
    const { error } = by === "email"
      ? await supabase.auth.signInWithOtp({ email: mail, options: { shouldCreateUser: false, emailRedirectTo: SITE } })
      : await supabase.auth.signInWithOtp({ phone: tel, options: { shouldCreateUser: false } });
    if (error) throw error;
    setCode(""); setPassword(""); setMode("reset-code"); toast("Code sent");
  }); };

  const reset = (e: Event) => { e.preventDefault(); void run(async () => {
    const problem = passwordProblem(password);
    if (problem) return toast(problem);
    const { error } = by === "email"
      ? await supabase.auth.verifyOtp({ email: mail, token: code.trim(), type: "email" })
      : await supabase.auth.verifyOtp({ phone: tel, token: code.trim(), type: "sms" });
    if (error) throw error;
    const { error: e2 } = await supabase.auth.updateUser({ password });
    if (e2) throw e2;
    toast("Password changed"); done();
  }); };

  const who = by === "email"
    ? <input type="email" autoComplete="email" placeholder="Email" value={email} onInput={e => setEmail(e.currentTarget.value)} required />
    : <input type="tel" autoComplete="tel" placeholder="Phone, e.g. 0712 345 678" value={phone} onInput={e => setPhone(e.currentTarget.value)} required />;
  const pass = (label: string, auto: string) =>
    <input type="password" autoComplete={auto} placeholder={label} value={password} onInput={e => setPassword(e.currentTarget.value)} required />;
  const switcher = (
    <div class="seg">
      <button type="button" class={by === "email" ? "on" : ""} onClick={() => setBy("email")}>Email</button>
      <button type="button" class={by === "phone" ? "on" : ""} onClick={() => setBy("phone")}>Phone</button>
    </div>
  );

  return (
    <section class="screen auth">
      <div class="brand">Primegram <b>Elite</b></div>
      <p class="muted center">Use your Primegram X account. Light on data, quick on any phone.</p>

      {mode === "signin" && <form onSubmit={signIn}>
        {switcher}{who}{pass("Password", "current-password")}
        <button class="btn wide" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
        <button type="button" class="link" onClick={() => setMode("reset")}>Forgot password?</button>
        <button type="button" class="btn ghost wide" onClick={() => { setBy("email"); setMode("signup"); }}>Create an account</button>
      </form>}

      {mode === "signup" && <form onSubmit={signUp}>
        <input placeholder="Full name" value={name} onInput={e => setName(e.currentTarget.value)} required />
        <input placeholder="Nickname" value={nickname} onInput={e => setNickname(e.currentTarget.value)} required />
        <select value={gender} onChange={e => setGender(e.currentTarget.value)} required>
          <option value="">Gender</option><option value="female">Female</option><option value="male">Male</option>
        </select>
        <label class="muted small">Date of birth<input type="date" value={dob} onInput={e => setDob(e.currentTarget.value)} required /></label>
        <input type="email" autoComplete="email" placeholder="Email" value={email} onInput={e => setEmail(e.currentTarget.value)} required />
        {pass("Password (8+ with A-z, 0-9 and a symbol)", "new-password")}
        <button class="btn wide" disabled={busy}>{busy ? "Creating…" : "Create account"}</button>
        <small class="muted">To sign up with a phone number, use the Primegram X app; you can then sign in here with it.</small>
        <button type="button" class="link" onClick={() => setMode("signin")}>I already have an account</button>
      </form>}

      {mode === "verify" && <form onSubmit={verify}>
        <p>Enter the 6-digit code we sent to {mail}.</p>
        <input inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="Code" value={code} onInput={e => setCode(e.currentTarget.value)} required />
        <button class="btn wide" disabled={busy}>Confirm</button>
        <button type="button" class="link" onClick={() => setMode("signin")}>Back</button>
      </form>}

      {mode === "reset" && <form onSubmit={sendReset}>
        <p>We'll send a code to the email or phone on your account.</p>
        {switcher}{who}
        <button class="btn wide" disabled={busy}>Send code</button>
        <button type="button" class="link" onClick={() => setMode("signin")}>Back</button>
      </form>}

      {mode === "reset-code" && <form onSubmit={reset}>
        <input inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="Code" value={code} onInput={e => setCode(e.currentTarget.value)} required />
        {pass("New password", "new-password")}
        <button class="btn wide" disabled={busy}>Change password</button>
        <button type="button" class="link" onClick={() => setMode("signin")}>Back</button>
      </form>}

      {mode === "signin" && <button class="link" onClick={() => { setGuest(true); go("feed"); }}>Look around without signing in</button>}
    </section>
  );
}
