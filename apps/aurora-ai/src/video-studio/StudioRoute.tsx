import { lazy, Suspense, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Clapperboard } from "lucide-react";
import AuroraAura from "@/components/AuroraAura";
import { useAuth } from "@/contexts/AuthContext";
import { refreshPlans } from "@/app/plans";
import { refreshCredits, type PlanId } from "@/app/credits";
import SignIn from "@/app/SignIn";
import StudioHome from "./StudioHome";
import StudioEditor from "./Editor";

const Plans = lazy(() => import("@/app/Plans"));

/** /video-studio and /video-studio/:projectId: needs an account; shows the plans or sign-in when the studio asks. */
export default function StudioRoute({ page }: { page: "home" | "editor" }) {
  const { user, loading } = useAuth();
  const nav = useNavigate();
  const [plansFor, setPlansFor] = useState<{ reason?: string; highlight?: PlanId } | null>(null);
  const [signIn, setSignIn] = useState<string | null>(null);
  useEffect(() => { if (!loading && user) { void refreshPlans(true); void refreshCredits(true); } }, [loading, user]);
  if (loading) return <div className="fixed inset-0 flex items-center justify-center bg-[#07061a]"><AuroraAura size={120} state="thinking" /></div>;
  if (!user) return (
    <div className="fixed inset-0 flex flex-col items-center justify-center gap-4 bg-[#07061a] p-6 text-center text-white">
      <Clapperboard className="h-10 w-10 text-fuchsia-300" />
      <h1 className="text-lg font-bold">Aurora Video Studio</h1>
      <p className="max-w-sm text-sm text-white/65">Edit your videos with text, captions, music, effects and AI. Sign in with your Primegram X account to start. It's free to try.</p>
      <button onClick={() => nav("/")} className="text-xs text-white/50 underline">Back to Aurora</button>
      <SignIn reason="Sign in with your Primegram X account to use Video Studio." onClose={() => nav("/")} />
    </div>
  );
  const needPlan = (why: string, needs?: PlanId) => setPlansFor({ reason: why || undefined, highlight: needs });
  const needSignIn = (why: string) => setSignIn(why);
  return (
    <>
      {page === "home" ? <StudioHome onNeedPlan={needPlan} onNeedSignIn={needSignIn} /> : <StudioEditor onNeedPlan={needPlan} onNeedSignIn={needSignIn} />}
      <Suspense fallback={null}>{plansFor && <div className="relative z-[100]"><Plans {...plansFor} signedIn onClose={() => setPlansFor(null)} onSignIn={() => { setPlansFor(null); setSignIn(""); }} /></div>}</Suspense>
      {signIn !== null && <div className="relative z-[100]"><SignIn reason={signIn || undefined} onClose={() => setSignIn(null)} /></div>}
    </>
  );
}
