// Sign-in: Primegram first (one tap, no password here), or email and password with the Primegram account.
import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Lock, Mail, MailCheck } from "lucide-react";
import { backend, IN_APP_GOOGLE } from "../lib/backend";
import type { Profile } from "../lib/types";
import { Button, SOFT, SPRING, Spinner } from "../components/ui";
import { t } from "../lib/i18n";

type Step = "home" | "signin" | "signup" | "check";

/** Google's "G" mark, in its own colours as Google's branding rules ask. */
function GoogleG() {
  return (
    <svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}

// Google refuses sign-in inside app WebViews. The Aether app (1.5 and up) sends it out to the phone's browser and
// takes the answer back; older app versions and other WebViews keep to the Primegram button.
const canGoogle = IN_APP_GOOGLE || !/AuroraChatAndroid|; wv\)/.test(navigator.userAgent);

function Logo({ line }: { line: string }) {
  return (
    <div className="mb-7 flex flex-col items-center text-center">
      <motion.div
        initial={{ scale: 0.6, rotate: -12 }}
        animate={{ scale: 1, rotate: 0 }}
        transition={{ ...SPRING, delay: 0.1 }}
        className="mb-4 h-20 w-20 overflow-hidden rounded-[22px] shadow-[0_0_40px_rgba(139,92,255,.55)]"
      >
        <img src="/chat/favicon.svg" alt="" className="h-full w-full" />
      </motion.div>
      <h1 className="text-[1.75rem] font-bold tracking-tight">{t("Aether")}</h1>
      <p className="mt-1 text-sm text-white/55">{line}</p>
    </div>
  );
}

const slide = { initial: { opacity: 0, x: 40 }, animate: { opacity: 1, x: 0 }, exit: { opacity: 0, x: -40 }, transition: SPRING };

export function SignIn({ onDone }: { onDone(p: Profile): void }) {
  const [step, setStep] = useState<Step>("home");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    const n = backend.takeNotice();
    if (n) setProblem(n);
  }, []);

  const ready = /^\S+@\S+\.\S+$/.test(email) && password.length >= 6 && (step !== "signup" || name.trim().length > 0);

  async function submit() {
    if (!ready || busy || (step !== "signin" && step !== "signup")) return;
    setProblem(null);
    setBusy(true);
    try {
      const me = await backend.primegramAuth(step, email.trim(), password, name.trim());
      if (me) onDone(me);
      else setStep("check");
    } catch (e) {
      setProblem((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function primegram() {
    setProblem(null);
    setBusy(true);
    try {
      await backend.connectPrimegram();
    } catch (e) {
      setProblem((e as Error).message);
      setBusy(false);
    }
  }

  async function google() {
    setProblem(null);
    setBusy(true);
    try {
      await backend.googleSignIn();
    } catch (e) {
      setProblem((e as Error).message);
      setBusy(false);
    }
  }

  const field = "glass-soft mt-3 h-12 w-full rounded-2xl px-4 placeholder:text-white/25";
  const go = (s: Step) => {
    setStep(s);
    setProblem(null);
  };

  return (
    <div className="safe-top flex min-h-dvh items-center justify-center p-4">
      <motion.div layout transition={SOFT} className="glass w-full max-w-[420px] overflow-hidden rounded-[36px] p-7">
        <AnimatePresence mode="wait" initial={false}>
          {step === "home" ? (
            <motion.div key="home" {...slide}>
              <Logo line={t("Messages, voice notes and calls with the people you follow on Primegram.")} />
              {problem && <p className="mb-3 text-center text-sm text-red-300">{problem}</p>}
              <Button className="w-full" disabled={busy} onClick={() => void primegram()}>
                {busy ? <Spinner /> : t("Sign in with Primegram")}
              </Button>
              {canGoogle && (
                <button
                  disabled={busy}
                  onClick={() => void google()}
                  className="mt-3 flex h-12 w-full items-center justify-center gap-3 rounded-2xl border border-black/10 bg-snow text-[0.9375rem] font-semibold text-[#1f1f1f] shadow-sm transition active:scale-[0.98] disabled:opacity-60"
                >
                  <GoogleG />
                  {t("Continue with Google")}
                </button>
              )}
              <p className="mt-3 text-center text-xs text-white/40">{t("You’ll sign in on Primegram, then come straight back here. Aether never sees your password.")}</p>
              <button onClick={() => go("signin")} className="mt-5 w-full text-center text-sm font-medium text-gold-glow">
                {t("Use email and password instead")}
              </button>
            </motion.div>
          ) : step === "check" ? (
            <motion.div key="check" {...slide} className="text-center">
              <MailCheck size={40} className="mx-auto mb-3 text-gold-glow drop-shadow-[0_0_10px_rgba(245,198,107,.7)]" />
              <h2 className="text-2xl font-bold tracking-tight">{t("Check your email")}</h2>
              <p className="mt-2 text-sm text-white/55">
                {t("We sent a confirmation link to")} <span className="text-white/80">{email}</span>. {t("Confirm it, then sign in.")}
              </p>
              <Button className="mt-6 w-full" onClick={() => go("signin")}>
                {t("Back to sign in")}
              </Button>
            </motion.div>
          ) : (
            <motion.div key="form" {...slide}>
              <Logo line={t("Sign in with your Primegram account — same login, same friends, same Aurora AI.")} />
              <div className="glass-soft flex rounded-2xl p-1">
                {(["signin", "signup"] as const).map((m) => (
                  <button key={m} onClick={() => go(m)} className={`relative h-10 flex-1 rounded-xl text-sm font-semibold ${step === m ? "text-white" : "text-white/50"}`}>
                    {step === m && <motion.span layoutId="pgmode" transition={SPRING} className="absolute inset-0 rounded-xl bg-white/[0.12]" />}
                    <span className="relative">{m === "signin" ? t("Sign in") : t("New to Primegram")}</span>
                  </button>
                ))}
              </div>
              {step === "signup" && <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder={t("Your name")} autoComplete="name" className={field} />}
              <div className="glass-soft mt-3 flex h-12 items-center gap-2 rounded-2xl px-4">
                <Mail size={17} className="text-gold" />
                <input
                  autoFocus
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  placeholder={t("Primegram email")}
                  className="h-full min-w-0 flex-1 bg-transparent placeholder:text-white/25"
                />
              </div>
              <input
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                type="password"
                placeholder={t("Password")}
                autoComplete={step === "signup" ? "new-password" : "current-password"}
                onKeyDown={(e) => e.key === "Enter" && void submit()}
                className={field}
              />
              {problem && <p className="mt-3 text-sm text-red-300">{problem}</p>}
              <Button className="mt-5 w-full" disabled={!ready || busy} onClick={() => void submit()}>
                {busy ? <Spinner /> : step === "signin" ? t("Sign in") : t("Create Primegram account")}
              </Button>
              <p className="mt-4 flex items-center justify-center gap-1.5 text-center text-[0.6875rem] text-white/35">
                <Lock size={11} /> {t("One Primegram account across Primegram, Aurora Market and Aether.")}
              </p>
              <button onClick={() => go("home")} className="mt-3 w-full text-center text-sm text-white/55">
                {t("Back")}
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
    </div>
  );
}
