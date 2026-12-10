// Sign-in: Primegram first (one tap, no password here), or email and password with the Primegram account.
import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Lock, Mail, MailCheck, MessageCircle } from "lucide-react";
import { backend } from "../lib/backend";
import type { Profile } from "../lib/types";
import { Button, SOFT, SPRING, Spinner } from "../components/ui";
import { t } from "../lib/i18n";

type Step = "home" | "signin" | "signup" | "check";

function Logo({ line }: { line: string }) {
  return (
    <div className="mb-7 flex flex-col items-center text-center">
      <motion.div
        initial={{ scale: 0.6, rotate: -12 }}
        animate={{ scale: 1, rotate: 0 }}
        transition={{ ...SPRING, delay: 0.1 }}
        className="mb-4 grid h-20 w-20 place-items-center rounded-[26px] bg-[radial-gradient(circle_at_30%_20%,#ff5a70,#8a1a2c_60%,#1a0a10)] shadow-[0_0_40px_rgba(224,53,75,.55),inset_0_1px_0_rgba(255,255,255,.45)]"
      >
        <MessageCircle size={38} className="text-gold-glow drop-shadow-[0_0_10px_rgba(245,198,107,.9)]" />
      </motion.div>
      <h1 className="text-[1.75rem] font-bold tracking-tight">{t("Aurora Chat")}</h1>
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
              <p className="mt-3 text-center text-xs text-white/40">{t("You’ll sign in on Primegram, then come straight back here. Aurora Chat never sees your password.")}</p>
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
                <Lock size={11} /> {t("One Primegram account across Primegram, Aurora Market and Aurora Chat.")}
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
