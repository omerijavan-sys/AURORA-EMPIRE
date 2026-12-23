/**
 * Astria Studio at /ai/studio (My Projects) and /ai/studio/:projectId (the editor). Signed out: sign in. Free and Lite: the
 * locked preview with Upgrade to Pro. The server checks Pro again on every call, so a stale plan in the app can't get in.
 */
import { lazy, Suspense, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { refreshCredits, usePlans } from "@/app/credits";
import SignIn from "@/app/SignIn";
import Locked from "./Locked";
import ProjectList from "./ProjectList";

const Editor = lazy(() => import("./Editor"));
const Plans = lazy(() => import("@/app/Plans"));
const PaymentHistory = lazy(() => import("@/app/PaymentHistory"));

const PRO_RANK = 2;

export default function Studio() {
  const { user, loading } = useAuth();
  const { projectId } = useParams();
  const nav = useNavigate();
  const { mine, plans } = usePlans();
  const [checked, setChecked] = useState(false);
  const [locked, setLocked] = useState(false);
  const [signIn, setSignIn] = useState(false);
  const [plansOpen, setPlansOpen] = useState(false);
  const [history, setHistory] = useState(false);

  useEffect(() => { document.title = "Astria Studio · Aurora AI"; return () => { document.title = "Aurora AI"; }; }, []);
  useEffect(() => {
    if (loading) return;
    if (!user) { setChecked(true); return; }
    setSignIn(false);
    void refreshCredits(true).finally(() => setChecked(true));
  }, [user, loading]);

  const rank = mine?.admin ? 99 : plans.find((p) => p.plan === (mine?.plan ?? "free"))?.rank ?? 0;
  const pro = !!user && !!mine && rank >= PRO_RANK && !mine.blocked;

  let body;
  if (loading || (user && !checked)) body = <div className="flex h-full items-center justify-center gap-2 text-sm text-zinc-400"><Loader2 className="h-4 w-4 animate-spin" />Opening Astria Studio…</div>;
  else if (!user || !pro || locked) body = <Locked signedIn={!!user} onUpgrade={() => setPlansOpen(true)} onSignIn={() => setSignIn(true)} onBack={() => { location.href = import.meta.env.BASE_URL; }} />;
  else if (projectId) body = <Suspense fallback={<div className="flex h-full items-center justify-center"><Loader2 className="h-5 w-5 animate-spin text-zinc-400" /></div>}>
      <Editor key={projectId} id={projectId} onLocked={() => setLocked(true)} onSignIn={() => setSignIn(true)} onPlans={() => setPlansOpen(true)} /></Suspense>;
  else body = <ProjectList onLocked={() => setLocked(true)} onSignIn={() => setSignIn(true)} />;

  return (
    <div className="fixed inset-0 flex flex-col overflow-hidden bg-[#0b0b10] text-white">
      <div className="safe-area-top min-h-0 flex-1">{body}</div>
      <Suspense fallback={null}>
        {plansOpen && <Plans signedIn={!!user} highlight="pro" reason="Astria Studio comes with Pro, Ultra and Max." onHistory={user ? () => setHistory(true) : undefined}
          onClose={() => { setPlansOpen(false); void refreshCredits(!!user).then(() => setLocked(false)); }} onSignIn={() => { setPlansOpen(false); setSignIn(true); }} />}
        {history && user && <PaymentHistory onClose={() => setHistory(false)} />}
      </Suspense>
      {signIn && !user && <SignIn reason="Sign in with your Primegram X account to use Astria Studio." onClose={() => { setSignIn(false); if (!user) nav("/studio"); }} />}
    </div>
  );
}
