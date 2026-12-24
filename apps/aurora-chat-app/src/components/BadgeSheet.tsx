// Nuron Verified: buy the blue badge through Paystack (M-Pesa or card), and see when it ends.
import { useEffect, useState } from "react";
import { BadgeCheck } from "lucide-react";
import { backend, type BadgeInfo } from "../lib/backend";
import { useApp } from "../lib/ctx";
import { Button, Sheet, Spinner } from "./ui";
import { t } from "../lib/i18n";

export function VerifiedBadge({ on, size = 15 }: { on?: boolean; size?: number }) {
  return on ? <BadgeCheck size={size} className="inline-block shrink-0 fill-[#2b8cff] text-white" aria-label={t("Verified")} /> : null;
}

export function BadgeSheet({ open, onClose }: { open: boolean; onClose(): void }) {
  const { me, setMe, toast } = useApp();
  const [info, setInfo] = useState<BadgeInfo | null>(null);
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const load = async () => {
    setProblem("");
    try {
      // Picks up a payment finished in the browser or by M-Pesa a little later.
      const done = await backend.badge("check");
      if (done.granted) {
        setMe(await backend.loadMe());
        toast(t("You're verified"));
      }
      setInfo(await backend.badge("info"));
    } catch (e) {
      setProblem((e as Error).message);
    }
  };
  useEffect(() => {
    if (!open) return;
    void load();
    const back = () => document.visibilityState === "visible" && void load();
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const pay = async () => {
    setBusy(true);
    try {
      const r = await backend.badge("start");
      if (r.url) location.href = r.url;
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const until = info?.expires_at && new Date(info.expires_at) > new Date() ? new Date(info.expires_at).toLocaleDateString() : null;
  return (
    <Sheet open={open} onClose={onClose} title={t("Nuron Verified")}>
      <div className="space-y-4 text-center">
        <BadgeCheck size={64} className="mx-auto fill-[#2b8cff] text-white drop-shadow-[0_0_20px_rgba(43,140,255,.7)]" />
        <p className="text-sm text-white/70">{t("A blue badge beside your name in Nuron. It shows you pay for Nuron; it doesn't prove who you are.")}</p>
        {problem ? (
          <p className="text-sm text-gold/90">{problem}</p>
        ) : !info ? (
          <Spinner />
        ) : (
          <>
            {until && <p className="text-sm text-emerald-300">{t("Active until {date}", { date: until })}</p>}
            {!until && me.is_verified && <p className="text-sm text-emerald-300">{t("Your account already has the blue badge.")}</p>}
            {info.blocker && <p className="text-sm text-gold/90">{t(info.blocker)}</p>}
            <p className="text-2xl font-bold">KSh {info.price_kes.toLocaleString()} <span className="text-sm font-normal text-white/50">{t("for {n} days", { n: info.days })}</span></p>
            <Button className="w-full" disabled={busy || !!info.blocker} onClick={() => void pay()}>
              {busy ? <Spinner /> : until ? t("Add more days with Paystack") : t("Pay with M-Pesa or card")}
            </Button>
            <p className="text-xs text-white/40">{t("Paid to Primegram through Paystack. No automatic renewal.")}</p>
          </>
        )}
      </div>
    </Sheet>
  );
}
