// Phone number check over WhatsApp. Free: the person sends our WhatsApp number a 6-digit code from the number
// they're verifying, so no SMS is ever sent. wa-link starts and finishes the check; wa-webhook receives the message.
import { useEffect, useRef, useState } from "react";
import { BadgeCheck, MessageCircle, Phone } from "lucide-react";
import { backend } from "../lib/backend";
import { Button, Sheet, Spinner } from "./ui";
import { t } from "../lib/i18n";

const COUNTRIES: [string, string][] = [
  ["+254", "🇰🇪 +254"], ["+255", "🇹🇿 +255"], ["+256", "🇺🇬 +256"], ["+250", "🇷🇼 +250"], ["+251", "🇪🇹 +251"], ["+257", "🇧🇮 +257"],
  ["+211", "🇸🇸 +211"], ["+252", "🇸🇴 +252"], ["+234", "🇳🇬 +234"], ["+27", "🇿🇦 +27"], ["+233", "🇬🇭 +233"],
  ["+1", "🇺🇸 +1"], ["+44", "🇬🇧 +44"], ["+91", "🇮🇳 +91"], ["+971", "🇦🇪 +971"],
];

/** "+254 712 345 678" -> "+254 ••• ••• 678": enough to recognise, not enough to copy. */
export const maskPhone = (e164: string) => {
  const d = e164.replace(/\D/g, "");
  const cc = COUNTRIES.map(([c]) => c.slice(1)).find((c) => d.startsWith(c)) ?? d.slice(0, Math.max(1, d.length - 9));
  return `+${cc}\u00a0•••\u00a0•••\u00a0${d.slice(-3)}`;
};

/** Builds +<country><number> from what was typed: a leading 0 is dropped, and a full +number is kept as typed. */
export const toE164 = (dial: string, local: string) => {
  const d = local.replace(/[^\d+]/g, "");
  return d.startsWith("+") ? d : `${dial}${d.replace(/^0+/, "")}`;
};

type Step = { kind: "form" } | { kind: "send"; code: string; link: string } | { kind: "done"; phone: string };

export function PhoneSheet({ open, onClose, verified, onVerified }: { open: boolean; onClose(): void; verified: string | null; onVerified(phone: string): void }) {
  const [step, setStep] = useState<Step>({ kind: "form" });
  const [dial, setDial] = useState("+254");
  const [local, setLocal] = useState("");
  const [busy, setBusy] = useState(false);
  const [change, setChange] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const timer = useRef(0);

  const stop = () => {
    window.clearInterval(timer.current);
    timer.current = 0;
  };
  useEffect(() => {
    if (!open) {
      stop();
      setStep({ kind: "form" });
      setProblem(null);
      setChange(false);
    }
    return stop;
  }, [open]);

  const e164 = toE164(dial, local);
  const valid = /^\+[1-9]\d{7,14}$/.test(e164);

  async function check(manual: boolean) {
    try {
      const r = await backend.waCheck();
      if (r.status === "verified") {
        stop();
        const phone = r.phone || e164;
        setStep({ kind: "done", phone });
        setProblem(null);
        onVerified(phone);
      } else if (r.status === "expired" || r.status === "used") {
        stop();
        setStep({ kind: "form" });
        setProblem(t("That code has expired. Start again."));
      } else if (manual) {
        setProblem(t("We haven’t received your WhatsApp message yet. Send it, then tap again."));
      }
    } catch (e) {
      if (manual) setProblem((e as Error).message);
    }
  }

  async function start() {
    if (!valid || busy) return;
    setBusy(true);
    setProblem(null);
    try {
      const r = await backend.waStart(e164);
      setStep({ kind: "send", ...r });
      stop();
      timer.current = window.setInterval(() => void check(false), 3000);
    } catch (e) {
      setProblem((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet open={open} onClose={onClose} title={t("Phone number")}>
      {step.kind === "done" || (verified && step.kind === "form" && !change) ? (
        <div className="text-center">
          <BadgeCheck size={44} className="mx-auto mb-3 text-emerald-300 drop-shadow-[0_0_12px_rgba(110,231,183,.6)]" />
          <p className="text-lg font-semibold">{t("Your number is verified")}</p>
          <p className="mt-1 text-white/55">{maskPhone(step.kind === "done" ? step.phone : verified!)}</p>
          <p className="mt-3 text-xs text-white/40">{t("Only you can see your number. It’s saved on your Primegram account.")}</p>
          <Button variant="ghost" className="mt-5 w-full" onClick={() => (step.kind === "done" ? onClose() : setChange(true))}>
            {step.kind === "done" ? t("Done") : t("Verify a different number")}
          </Button>
        </div>
      ) : step.kind === "send" ? (
        <div>
          <p className="text-sm text-white/70">{t("Send this message on WhatsApp from {phone}:", { phone: maskPhone(e164) })}</p>
          <div className="glass-soft mt-3 rounded-2xl p-4 text-center">
            <p className="text-xs uppercase tracking-wider text-white/45">{t("Your code")}</p>
            <p className="mt-1 font-mono text-3xl font-bold tracking-[0.3em]">{step.code}</p>
          </div>
          <a
            href={step.link}
            target="_blank"
            rel="noopener"
            className="mt-4 flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-[#25d366] font-semibold text-snow shadow-[0_10px_30px_-10px_rgba(37,211,102,.9)]"
          >
            <MessageCircle size={19} />
            {t("Open WhatsApp and send it")}
          </a>
          <p className="mt-3 flex items-center justify-center gap-2 text-center text-xs text-white/45">
            <Spinner size={12} /> {t("Waiting for your message. This page updates by itself.")}
          </p>
          {problem && <p className="mt-3 text-center text-sm text-red-300">{problem}</p>}
          <Button variant="ghost" className="mt-4 w-full" onClick={() => void check(true)}>
            {t("I’ve sent it, check now")}
          </Button>
          <button onClick={() => { stop(); setStep({ kind: "form" }); setProblem(null); }} className="mt-3 w-full text-center text-sm text-white/50">
            {t("Use a different number")}
          </button>
        </div>
      ) : (
        <div>
          <p className="text-sm text-white/60">{t("Verify your number for free with WhatsApp. No SMS is sent: you send us a short code from your own WhatsApp.")}</p>
          <div className="mt-4 flex gap-2">
            <select
              value={dial}
              onChange={(e) => setDial(e.target.value)}
              aria-label={t("Country code")}
              className="glass-soft h-12 w-[7.5rem] flex-none rounded-2xl bg-transparent px-3"
            >
              {COUNTRIES.map(([v, label]) => (
                <option key={v} value={v} className="bg-obsidian">
                  {label}
                </option>
              ))}
            </select>
            <span className="glass-soft flex h-12 min-w-0 flex-1 items-center gap-2 rounded-2xl px-4">
              <Phone size={16} className="text-gold" />
              <input
                value={local}
                onChange={(e) => setLocal(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && void start()}
                type="tel"
                inputMode="tel"
                autoComplete="tel-national"
                placeholder="712 345 678"
                className="h-full min-w-0 flex-1 bg-transparent placeholder:text-white/25"
              />
            </span>
          </div>
          {problem && <p className="mt-3 text-sm text-red-300">{problem}</p>}
          <Button className="mt-4 w-full" disabled={!valid || busy} onClick={() => void start()}>
            {busy ? <Spinner /> : t("Verify with WhatsApp")}
          </Button>
          <p className="mt-3 text-center text-xs text-white/40">{t("Free, and your number stays private. Use the number your WhatsApp is on.")}</p>
        </div>
      )}
    </Sheet>
  );
}
