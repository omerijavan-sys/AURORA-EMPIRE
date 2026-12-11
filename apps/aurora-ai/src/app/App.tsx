import { useEffect, useState } from "react";
import { BrowserRouter, Route, Routes, useLocation } from "react-router-dom";
import { Toaster } from "sonner";
import { LogOut, Mic, MessageCircle } from "lucide-react";
import { AuthProvider, useAuth } from "@/contexts/AuthContext";
import PrimeAIChat from "@/components/PrimeAIChat";
import AuroraVoiceHost from "@/components/AuroraVoiceHost";
import AuroraAura from "@/components/AuroraAura";
import SignIn from "./SignIn";

const PRIMEGRAM = "https://primegramx.co.ke";

/** Aurora opens Primegram pages by voice or text ("open sports"). Those live in Primegram X, so go there. */
const ToPrimegram = () => {
  const { pathname, search } = useLocation();
  useEffect(() => { location.assign(`${PRIMEGRAM}${pathname}${search}`); }, [pathname, search]);
  return <div className="fixed inset-0 flex items-center justify-center bg-[#07061a] text-sm text-white/70">Opening Primegram X…</div>;
};

/** Aurora's home: the chat opens straight away, exactly as in Primegram X. Closing it leaves the orb to tap. */
const Home = () => {
  const { user, signOut } = useAuth();
  const [open, setOpen] = useState(true);
  useEffect(() => {
    const show = () => setOpen(true);
    window.addEventListener("prime:openOrb", show);
    return () => window.removeEventListener("prime:openOrb", show);
  }, []);
  const name = (user?.user_metadata?.full_name as string | undefined) || user?.email || "you";
  return (
    <div className="fixed inset-0 flex flex-col overflow-hidden bg-[#07061a] text-white">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(124,58,237,0.35),transparent_60%),radial-gradient(ellipse_at_bottom_right,rgba(6,182,212,0.22),transparent_55%)]" />
      <header className="safe-area-top relative z-10 flex items-center justify-between px-4 pt-3">
        <h1 className="bg-gradient-to-r from-cyan-300 via-violet-300 to-fuchsia-300 bg-clip-text text-lg font-black tracking-[0.35em] text-transparent">AURORA</h1>
        <button onClick={() => void signOut()} className="flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 text-xs backdrop-blur"><LogOut className="h-3.5 w-3.5" />Sign out</button>
      </header>
      <main className="relative z-10 flex flex-1 flex-col items-center justify-center gap-5 px-6 text-center">
        <button onClick={() => setOpen(true)} aria-label="Open Aurora" className="rounded-full active:scale-95"><AuroraAura size={210} /></button>
        <p className="text-sm text-white/70">Hi {name}. Tap Aurora to chat, or talk to her hands-free.</p>
        <div className="flex flex-wrap justify-center gap-2">
          <button onClick={() => setOpen(true)} className="flex items-center gap-1.5 rounded-full bg-gradient-to-r from-cyan-400 to-fuchsia-500 px-4 py-2 text-sm font-semibold text-black"><MessageCircle className="h-4 w-4" />Chat</button>
          <button onClick={() => window.dispatchEvent(new Event("aurora:voice"))} className="flex items-center gap-1.5 rounded-full bg-gradient-to-r from-emerald-300 to-cyan-400 px-4 py-2 text-sm font-bold text-black"><Mic className="h-4 w-4" />Voice mode</button>
        </div>
        <a href={PRIMEGRAM} className="text-xs text-white/50 underline">Open Primegram X</a>
      </main>
      <PrimeAIChat open={open} onClose={() => setOpen(false)} onOpen={() => setOpen(true)} />
      <AuroraVoiceHost />
    </div>
  );
};

const Gate = () => {
  const { session, loading } = useAuth();
  if (loading) return <div className="fixed inset-0 flex items-center justify-center bg-[#07061a]"><AuroraAura size={140} state="thinking" /></div>;
  if (!session) return <SignIn />;
  return (
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="*" element={<ToPrimegram />} />
    </Routes>
  );
};

const App = () => (
  <BrowserRouter basename="/ai">
    <AuthProvider>
      <Gate />
      <Toaster theme="dark" position="top-center" richColors />
    </AuthProvider>
  </BrowserRouter>
);
export default App;
