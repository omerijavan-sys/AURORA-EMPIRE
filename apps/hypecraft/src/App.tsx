import { AnimatePresence, motion } from "framer-motion";
import { Loader2, LogOut, User } from "lucide-react";
import { useEffect, useState } from "react";
import { AuthSheet } from "./components/AuthSheet";
import { CompareTray } from "./components/CompareSheet";
import { QuickView } from "./components/QuickView";
import { Ambient, Dock, Toasts, useSpecular } from "./components/ui";
import { useApp } from "./lib/store";
import { fn, signOut } from "./lib/supabase";
import { Bag } from "./views/Bag";
import { Drops } from "./views/Drops";
import { Explore } from "./views/Explore";
import { Lens, type LensQuery } from "./views/Lens";
import { Vault } from "./views/Vault";

export default function App() {
  useSpecular();
  const { tab, setTab, session, setAuthOpen, toast, clearBag, signingIn } = useApp();
  const [lensQ, setLensQ] = useState<LensQuery>(null);
  const ask = (q?: string, file?: File) => { setLensQ({ q, file, n: Date.now() }); setTab("lens"); };

  // Back from Paystack's secure page (M-Pesa or card): confirm with the server, never trust the URL.
  useEffect(() => {
    const ref = new URLSearchParams(location.search).get("paid") || new URLSearchParams(location.search).get("reference");
    if (!ref || !/^BZ-[A-F0-9]{12}$/.test(ref)) return;
    history.replaceState(null, "", location.pathname);
    const check = async (n = 0) => {
      try { const r = await fn<{ status: string; reason?: string }>("bz-checkout", { action: "verify", payment_ref: ref });
        if (r.status === "paid") { clearBag(); toast("Paid ✦ Funds are locked in the escrow vault"); setTab("vault"); return; }
        if (r.status === "late_refund_due") { toast("Your payment arrived after the items were released. It will be refunded.", "err"); setTab("vault"); return; }
        if (r.status === "failed") { toast(r.reason ? `Payment didn't go through: ${r.reason}` : "Payment didn't go through", "err"); setTab("bag"); return; }
        if (r.status === "expired" && n >= 3) { toast("Payment not received. Your bag is still here.", "err"); setTab("bag"); return; }
      } catch { /* session may still be loading */ }
      if (n < 10) setTimeout(() => check(n + 1), 2500);
      else toast("Still confirming with Paystack — your Vault updates by itself once it's through.");
    };
    toast("Confirming your payment with Paystack…");
    setTimeout(() => check(), 600);
  }, []); // eslint-disable-line

  const name = (session?.user.user_metadata?.display_name as string) || session?.user.email?.split("@")[0];
  return (
    <>
      <Ambient />
      <header className="sticky top-0 z-30 px-4 pt-[max(10px,env(safe-area-inset-top))]">
        <div className="glass mx-auto flex h-14 max-w-6xl items-center justify-between rounded-[22px] pl-3 pr-1.5">
          <button onClick={() => setTab("explore")} className="flex items-center gap-2.5">
            <img src="./icon.svg" alt="" className="h-8 w-8 rounded-[10px]" />
            <span className="text-[17px] font-bold tracking-tight">Hype<span className="bg-gradient-to-r from-[#ff4d6d] to-[#f5c26b] bg-clip-text text-transparent">Craft</span></span>
          </button>
          {session ? (
            <div className="flex items-center gap-1">
              <button onClick={() => setTab("vault")} className="flex items-center gap-2 rounded-full bg-white/[.07] py-1.5 pl-1.5 pr-3 text-sm">
                <span className="grid h-7 w-7 place-items-center rounded-full bg-gradient-to-br from-crimson to-gold text-xs font-bold">{name?.[0]?.toUpperCase()}</span><span className="hidden max-w-[120px] truncate sm:inline">{name}</span></button>
              <button aria-label="Sign out" onClick={() => signOut().then(() => toast("Signed out"))} className="grid h-10 w-10 place-items-center rounded-full text-white/55 hover:bg-white/10"><LogOut size={17} /></button>
            </div>
          ) : signingIn ? <span className="flex items-center gap-2 px-3 text-sm text-white/60"><Loader2 size={15} className="animate-spin" /> Signing in…</span>
            : <button onClick={() => setAuthOpen(true)} className="btn-glass !py-2 text-sm"><User size={15} /> Sign in</button>}
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 pb-40 pt-4">
        <AnimatePresence mode="wait">
          <motion.div key={tab} initial={{ opacity: 0, y: 10, filter: "blur(6px)" }} animate={{ opacity: 1, y: 0, filter: "blur(0px)" }} exit={{ opacity: 0, y: -8, filter: "blur(4px)" }} transition={{ duration: 0.25 }}>
            {tab === "explore" && <Explore ask={ask} />}
            {tab === "lens" && <Lens query={lensQ} />}
            {tab === "drops" && <Drops />}
            {tab === "bag" && <Bag />}
            {tab === "vault" && <Vault />}
          </motion.div>
        </AnimatePresence>
      </main>
      <CompareTray /><Dock /><QuickView /><AuthSheet /><Toasts />
    </>
  );
}
