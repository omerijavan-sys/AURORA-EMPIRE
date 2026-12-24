// The app lock: a PIN screen over everything, and the sheet that sets it up.
import { useEffect, useState, type ReactNode } from "react";
import { Lock as LockIcon } from "lucide-react";
import { checkPin, clearLock, getLock, setLock } from "../lib/lock";
import { Button, Sheet } from "./ui";
import { t } from "../lib/i18n";

const PinInput = ({ value, onChange, label }: { value: string; onChange(v: string): void; label: string }) => (
  <input
    type="password" inputMode="numeric" autoComplete="off" maxLength={8} value={value} aria-label={label} placeholder={label}
    onChange={(e) => onChange(e.target.value.replace(/\D/g, ""))}
    className="glass-soft h-12 w-full rounded-2xl bg-transparent px-4 text-center text-lg tracking-[0.4em] placeholder:text-sm placeholder:tracking-normal"
  />
);

/** Shows the app only after the right PIN, again after it has been away for a while. */
export function LockGate({ children, onForgot }: { children: ReactNode; onForgot(): void }) {
  const [locked, setLocked] = useState(() => !!getLock());
  const [pin, setPin] = useState("");
  const [wrong, setWrong] = useState(0);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let hidden = 0;
    const onVis = () => {
      const lock = getLock();
      if (document.visibilityState === "hidden") hidden = Date.now();
      else if (lock && hidden && Date.now() - hidden >= lock.after * 1000) setLocked(true);
    };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);
  const open = async () => {
    if (busy || pin.length < 4) return;
    setBusy(true);
    // Each wrong PIN makes the next try wait longer.
    await new Promise((r) => setTimeout(r, Math.min(wrong * 1000, 30000)));
    if (await checkPin(pin)) {
      setLocked(false);
      setWrong(0);
    } else setWrong(wrong + 1);
    setPin("");
    setBusy(false);
  };
  // The app stays mounted so calls and messages keep arriving behind the lock.
  return (
    <>
      <div inert={locked} className={locked ? "invisible" : undefined}>{children}</div>
      {locked && (
        <form
          className="fixed inset-0 z-[100] flex flex-col items-center justify-center gap-4 bg-obsidian p-8"
          onSubmit={(e) => {
            e.preventDefault();
            void open();
          }}
        >
          <LockIcon size={40} className="text-gold-glow" />
          <p className="text-lg font-semibold">{t("Nuron is locked")}</p>
          <div className="w-full max-w-[260px] space-y-3">
            <PinInput value={pin} onChange={setPin} label={t("Enter PIN")} />
            <Button type="submit" className="w-full" disabled={busy || pin.length < 4}>{t("Unlock")}</Button>
          </div>
          {wrong > 0 && <p className="text-sm text-red-300">{t("Wrong PIN")}</p>}
          <button type="button" onClick={() => { clearLock(); onForgot(); }} className="mt-4 text-sm text-white/50">
            {t("Forgot PIN? Log out")}
          </button>
        </form>
      )}
    </>
  );
}

export function LockSheet({ open, onClose, toast }: { open: boolean; onClose(): void; toast(s: string): void }) {
  const [pin, setPin] = useState("");
  const [again, setAgain] = useState("");
  const [after, setAfter] = useState(60);
  const on = !!getLock();
  const done = (msg: string) => {
    setPin("");
    setAgain("");
    toast(msg);
    onClose();
  };
  return (
    <Sheet open={open} onClose={onClose} title={t("App lock")}>
      <div className="space-y-3">
        {on ? (
          <>
            <PinInput value={pin} onChange={setPin} label={t("Enter PIN")} />
            <Button variant="danger" className="w-full" disabled={pin.length < 4} onClick={() => void checkPin(pin).then((ok) => (ok ? (clearLock(), done(t("App lock off"))) : toast(t("Wrong PIN"))))}>
              {t("Turn off app lock")}
            </Button>
          </>
        ) : (
          <>
            <p className="text-[0.8125rem] text-white/55">{t("Choose a PIN of 4 to 8 digits. It stays on this device.")}</p>
            <PinInput value={pin} onChange={setPin} label={t("New PIN")} />
            <PinInput value={again} onChange={setAgain} label={t("Repeat PIN")} />
            <select value={after} onChange={(e) => setAfter(Number(e.target.value))} aria-label={t("Lock after")} className="glass-soft h-12 w-full rounded-2xl bg-transparent px-4 text-white [&>option]:text-black">
              <option value={0}>{t("Lock immediately")}</option>
              <option value={60}>{t("Lock after 1 minute")}</option>
              <option value={900}>{t("Lock after 15 minutes")}</option>
            </select>
            <Button className="w-full" disabled={pin.length < 4 || pin !== again} onClick={() => void setLock(pin, after).then(() => done(t("App lock on")))}>
              {t("Turn on app lock")}
            </Button>
          </>
        )}
      </div>
    </Sheet>
  );
}
