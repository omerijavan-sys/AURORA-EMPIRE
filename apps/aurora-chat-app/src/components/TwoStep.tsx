// Two-step verification with an authenticator app (TOTP): setup in Settings, and the code asked at sign-in.
import { useEffect, useState, type ReactNode } from "react";
import { ShieldCheck } from "lucide-react";
import { backend } from "../lib/backend";
import { Button, Sheet, Spinner } from "./ui";
import { t } from "../lib/i18n";

const CodeInput = ({ value, onChange }: { value: string; onChange(v: string): void }) => (
  <input
    inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={value} aria-label={t("6-digit code")} placeholder={t("6-digit code")}
    onChange={(e) => onChange(e.target.value.replace(/\D/g, ""))}
    className="glass-soft h-12 w-full rounded-2xl bg-transparent px-4 text-center text-lg tracking-[0.3em] placeholder:text-sm placeholder:tracking-normal"
  />
);

/** Holds the app back until the code is given, for accounts that have two-step verification. */
export function TwoStepGate({ children, onCancel }: { children: ReactNode; onCancel(): void }) {
  const [state, setState] = useState<"checking" | "ask" | "ok">("checking");
  const [factor, setFactor] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [problem, setProblem] = useState("");
  useEffect(() => {
    void (async () => {
      try {
        if (!(await backend.needsTwoStep())) return setState("ok");
        setFactor(await backend.twoStepFactor());
        setState("ask");
      } catch {
        // Offline: the saved session opens as before; the server still checks what it protects.
        setState("ok");
      }
    })();
  }, []);
  if (state === "ok") return <>{children}</>;
  if (state === "checking") return <div className="grid min-h-dvh place-items-center"><Spinner size={28} /></div>;
  return (
    <form
      className="flex min-h-dvh flex-col items-center justify-center gap-4 p-8"
      onSubmit={(e) => {
        e.preventDefault();
        if (factor) void backend.verifyTwoStep(factor, code).then(() => setState("ok")).catch((x: Error) => { setProblem(x.message); setCode(""); });
      }}
    >
      <ShieldCheck size={40} className="text-gold-glow" />
      <p className="text-lg font-semibold">{t("Two-step verification")}</p>
      <p className="text-center text-sm text-white/55">{t("Enter the code from your authenticator app.")}</p>
      <div className="w-full max-w-[260px] space-y-3">
        <CodeInput value={code} onChange={setCode} />
        <Button type="submit" className="w-full" disabled={code.length !== 6}>{t("Verify")}</Button>
      </div>
      {problem && <p className="text-sm text-red-300">{problem}</p>}
      <button type="button" onClick={onCancel} className="text-sm text-white/50">{t("Log out")}</button>
    </form>
  );
}

export function TwoStepSheet({ open, onClose, toast }: { open: boolean; onClose(): void; toast(s: string): void }) {
  const [factor, setFactor] = useState<string | null | undefined>(undefined);
  const [setup, setSetup] = useState<{ factorId: string; qr: string; secret: string } | null>(null);
  const [code, setCode] = useState("");
  const fail = (e: Error) => toast(e.message);
  useEffect(() => {
    if (!open) return;
    setSetup(null);
    setCode("");
    void backend.twoStepFactor().then(setFactor).catch(fail);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  return (
    <Sheet open={open} onClose={onClose} title={t("Two-step verification")}>
      <div className="space-y-3 text-center">
        {factor === undefined ? (
          <Spinner />
        ) : factor ? (
          <>
            <p className="text-sm text-emerald-300">{t("Two-step verification is on.")}</p>
            <p className="text-[0.8125rem] text-white/55">{t("Enter a current code to turn it off.")}</p>
            <CodeInput value={code} onChange={setCode} />
            <Button variant="danger" className="w-full" disabled={code.length !== 6} onClick={() => void backend.verifyTwoStep(factor, code).then(() => backend.disableTwoStep(factor)).then(() => { setFactor(null); setCode(""); toast(t("Two-step verification off")); }).catch(fail)}>
              {t("Turn off")}
            </Button>
          </>
        ) : setup ? (
          <>
            <p className="text-[0.8125rem] text-white/55">{t("Scan this with an authenticator app, then enter the code it shows.")}</p>
            <img src={setup.qr} alt={t("QR code")} className="mx-auto h-44 w-44 rounded-xl bg-white p-2" />
            <p className="select-all break-all font-mono text-xs text-white/60">{setup.secret}</p>
            <CodeInput value={code} onChange={setCode} />
            <Button className="w-full" disabled={code.length !== 6} onClick={() => void backend.verifyTwoStep(setup.factorId, code).then(() => { setFactor(setup.factorId); setCode(""); toast(t("Two-step verification on")); }).catch(fail)}>
              {t("Verify")}
            </Button>
          </>
        ) : (
          <>
            <p className="text-[0.8125rem] text-white/55">{t("Ask for a code from an authenticator app whenever you sign in. This applies to your whole Primegram account.")}</p>
            <p className="text-[0.8125rem] text-gold/90">{t("If you lose the authenticator you can lose access, so save the setup key somewhere safe.")}</p>
            <Button className="w-full" onClick={() => void backend.enrollTwoStep().then(setSetup).catch(fail)}>{t("Set up")}</Button>
          </>
        )}
      </div>
    </Sheet>
  );
}
