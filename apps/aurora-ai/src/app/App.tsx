import { lazy, Suspense, useCallback, useEffect, useState } from "react";
import { BrowserRouter, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { Toaster, toast } from "sonner";
import { Ban, Clapperboard, Code2, FolderKanban, LogIn, Menu, Mic, MessageCircle, Settings as Cog, ShieldCheck, Sparkles } from "lucide-react";
import { AuthProvider, useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import PrimeAIChat, { type ChatProject, type Msg } from "@/components/PrimeAIChat";
import AuroraVoiceHost from "@/components/AuroraVoiceHost";
import AuroraAura from "@/components/AuroraAura";
import SignIn from "./SignIn";
import Sidebar from "./Sidebar";
import { applyLook, getSettings } from "./settings";
import { deleteChat, listChats, listProjects, loadChat, pinChat, projectFiles, refreshWeather, renameChat, setChatProject, type ChatSummary, type Project, type ProjectFile } from "./chatApi";
import { blockedText, confirmPayments, refreshPlans, usePlans, type PlanId } from "./plans";
import { refreshCredits } from "./credits";
import { forgetConnectors, refreshConnectors } from "./connectors";
import { CreditsBadge } from "./CreditsBar";

const Settings = lazy(() => import("./Settings"));
const AuraCode = lazy(() => import("./code/AuraCode"));
const Workspace = lazy(() => import("@/workspace/Workspace"));
const Plans = lazy(() => import("./Plans"));
const PaymentHistory = lazy(() => import("./PaymentHistory"));
const Admin = lazy(() => import("./Admin"));
const Connectors = lazy(() => import("./Connectors"));
const Projects = lazy(() => import("./Projects"));
const Studio = lazy(() => import("@/studio/Studio"));
const StudioRoute = lazy(() => import("@/video-studio/StudioRoute"));
const AssistantOverlay = lazy(() => import("./AssistantOverlay"));
const PRIMEGRAM = "https://primegramx.co.ke";
const newId = () => crypto.randomUUID();

/** Aurora opens Primegram pages by voice or text ("open sports"). Those live in Primegram X, so go there. */
const ToPrimegram = () => {
  const { pathname, search } = useLocation();
  useEffect(() => { location.assign(`${PRIMEGRAM}${pathname}${search}`); }, [pathname, search]);
  return <div className="fixed inset-0 flex items-center justify-center bg-[#07061a] text-sm text-white/70">Opening Primegram X…</div>;
};

/**
 * Google sign-in comes back with the session in the address (#access_token=…&refresh_token=…). Supabase reads it when the
 * page loads, but the Android app brings people back by changing only the part after # in a page that is already open, so
 * the page doesn't reload: take the tokens here too. Also says why, when Google or Supabase sends back an error.
 */
function useSignInReturn() {
  useEffect(() => {
    const take = async () => {
      const h = new URLSearchParams(location.hash.replace(/^#/, ""));
      const clear = () => history.replaceState(null, "", `${location.pathname}${location.search}`);
      const err = h.get("error_description") || h.get("error");
      if (err) { clear(); toast.error(`Sign-in didn't finish: ${err.replace(/\+/g, " ")}`); return; }
      const access_token = h.get("access_token"), refresh_token = h.get("refresh_token");
      if (!access_token || !refresh_token) return;
      const { data } = await supabase.auth.getSession();
      if (data.session?.access_token !== access_token) {
        const { error } = await supabase.auth.setSession({ access_token, refresh_token });
        if (error) { toast.error("Sign-in didn't finish. Please try again."); return; }
      }
      clear();
    };
    const onHash = () => { void take(); };
    // on load Supabase reads the address itself; give it a moment, then pick up anything it left
    const t = window.setTimeout(onHash, 1500);
    window.addEventListener("hashchange", onHash);
    return () => { window.clearTimeout(t); window.removeEventListener("hashchange", onHash); };
  }, []);
}

/** The Connectors link was opened without an account. */
const SignInFirst = ({ onClose, onSignIn }: { onClose: () => void; onSignIn: () => void }) => {
  useEffect(() => { onSignIn(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  void onClose; return null;
};

const Home = () => {
  const { user, loading } = useAuth();
  const signedIn = !!user;
  const [open, setOpen] = useState(true);
  const [modelsFocus, setModelsFocus] = useState(false);
  const [chat, setChat] = useState<{ id: string; initial: Msg[]; key: number; project?: ChatProject }>(() => ({ id: newId(), initial: [], key: 0 }));
  // Aurora AI 3.8: Projects (null until the database part is switched on), and the one open in the Projects screen
  const [projects, setProjects] = useState<Project[] | null>(null);
  const [projectsAt, setProjectsAt] = useState<string | null>(null);
  const refreshProjects = useCallback(async () => { if (!signedIn) { setProjects(null); return; } try { setProjects(await listProjects()); } catch { /* keep what we have */ } }, [signedIn]);
  useEffect(() => { void refreshProjects(); }, [refreshProjects]);
  const asChatProject = (p: Project, files: ProjectFile[]): ChatProject => ({ id: p.id, name: p.name, instructions: p.instructions, files: files.map((f) => ({ name: f.name, text: f.content })) });
  const [chats, setChats] = useState<ChatSummary[]>([]);
  const [loadingChats, setLoadingChats] = useState(false);
  const [panel, setPanel] = useState(false);
  const [screen, setScreen] = useState<"" | "settings" | "code" | "admin" | "connectors" | "workspace" | "projects">(() => { const q = new URLSearchParams(location.search); return q.has("code") ? "code" : q.has("workspace") ? "workspace" : q.has("connectors") ? "connectors" : ""; });
  const [signIn, setSignIn] = useState<string | null>(null);
  const [plansFor, setPlansFor] = useState<{ reason?: string; highlight?: PlanId } | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const { mine, plans } = usePlans();
  const navigate = useNavigate();
  const studioOpen = !!mine && (mine.admin || (plans.find((p) => p.plan === mine.plan)?.rank ?? 0) >= 2);
  useSignInReturn();

  useEffect(() => { applyLook(); if (getSettings().location) void refreshWeather(); }, []);
  useEffect(() => {
    const show = () => setOpen(true);
    window.addEventListener("prime:openOrb", show);
    return () => window.removeEventListener("prime:openOrb", show);
  }, []);
  const refresh = useCallback(async () => {
    if (!signedIn) { setChats([]); return; }
    setLoadingChats(true);
    try { setChats(await listChats()); } catch { /* offline: keep what we have */ } finally { setLoadingChats(false); }
  }, [signedIn]);
  useEffect(() => { void refresh(); if (signedIn) setSignIn(null); }, [refresh, signedIn]);
  // Plans, and payments coming back from Paystack (?reference=aai_…), checked again whenever the app opens
  useEffect(() => {
    if (loading) return;
    void refreshPlans(signedIn);
    void refreshCredits(signedIn);
    if (!signedIn) { forgetConnectors(); return; }
    const q = new URLSearchParams(location.search);
    const ref = q.get("reference") || q.get("trxref");
    if (ref) { q.delete("reference"); q.delete("trxref"); history.replaceState(null, "", `${location.pathname}${q.toString() ? `?${q}` : ""}`); }
    void confirmPayments(ref).then((r) => {
      if (r?.kind === "topup") { toast.success(`${Number(r.credits ?? 0).toLocaleString("en-KE")} credits added. They never expire.`); void refreshCredits(true); }
      else if (r?.plan) { toast.success(`You’re on Aurora AI ${r.plan[0].toUpperCase()}${r.plan.slice(1)}. Enjoy!`); void refreshPlans(true); void refreshCredits(true); }
      else if (r?.failed && ref) toast.error("That payment didn't go through, so nothing was added.");
      else if (ref) toast("Your payment is still being confirmed. It will show up here shortly.");
    }).catch(() => { if (ref) toast("We'll confirm your payment the next time you open Aurora AI."); });
    // back from signing in to an app through Composio (?connectors=return&toolkit=…&status=success|failed)
    if (q.get("connectors") === "return") {
      const ok = q.get("status") !== "failed", app = q.get("toolkit") ?? "";
      for (const k of ["connectors", "toolkit", "status", "connected_account_id", "appName"]) q.delete(k);
      history.replaceState(null, "", `${location.pathname}${q.toString() ? `?${q}` : ""}`);
      setScreen("connectors");
      void refreshConnectors().then((v) => {
        const a = v.apps.find((x) => x.slug === app);
        if (a?.status === "connected") toast.success(`${a.name} is connected. Try asking Aurora about it.`);
        else if (!ok) toast.error(`${a?.name ?? "The app"} wasn't connected. You can try again.`);
      }).catch(() => {});
    } else if (q.has("connectors")) { q.delete("connectors"); history.replaceState(null, "", `${location.pathname}${q.toString() ? `?${q}` : ""}`); }
    else void refreshConnectors().catch(() => {});
  }, [signedIn, loading]);

  const startNew = () => { setChat((c) => ({ id: newId(), initial: [], key: c.key + 1 })); setPanel(false); setOpen(true); };
  const pick = async (id: string, projectId?: string | null) => {
    try {
      const pid = projectId ?? chats.find((c) => c.id === id)?.project ?? null;
      const p = pid ? projects?.find((x) => x.id === pid) : undefined;
      const [msgs, files] = await Promise.all([loadChat(id), p ? projectFiles(p.id).catch(() => [] as ProjectFile[]) : Promise.resolve([] as ProjectFile[])]);
      setChat((c) => ({ id, initial: msgs.map((m) => ({ role: m.role, content: m.content, saved: true })), key: c.key + 1, project: p ? asChatProject(p, files) : undefined }));
      setPanel(false); setOpen(true); if (screen === "projects") setScreen("");
    } catch (e) { toast.error(e instanceof Error ? e.message : "Couldn't open that chat"); }
  };
  /** A new chat in a project: it joins the project once its first answer is saved. */
  const startInProject = (p: Project, files: ProjectFile[]) => { setChat((c) => ({ id: newId(), initial: [], key: c.key + 1, project: asChatProject(p, files) })); setScreen(""); setPanel(false); setOpen(true); };
  const onSaved = async (id: string) => {
    const c = chats.find((x) => x.id === id);
    if (chat.project && chat.id === id && c?.project !== chat.project.id) await setChatProject(id, chat.project.id).catch(() => false);
    void refresh(); if (chat.project) void refreshProjects();
  };
  const needSignIn = (why: string) => setSignIn(why);
  const needPlan = (why: string, needs?: PlanId) => setPlansFor({ reason: why || undefined, highlight: needs });
  const openWorkspace = () => { setPanel(false); if (!signedIn) needSignIn("Sign in to use the Workspace: build projects with Aurora, edit code and preview it."); else setScreen("workspace"); };
  const openCode = () => { setPanel(false); if (!signedIn) needSignIn("Sign in to use Aura Code: Aurora codes, commits, pushes and deploys in your GitHub repositories."); else setScreen("code"); };

  if (loading) return <div className="fixed inset-0 flex items-center justify-center bg-[#07061a]"><AuroraAura size={140} state="thinking" /></div>;
  const name = (user?.user_metadata?.full_name as string | undefined) || user?.email || "Guest";
  const avatar = user?.user_metadata?.avatar_url as string | undefined;

  return (
    <div className="fixed inset-0 flex flex-col overflow-hidden bg-[#07061a] text-white">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(124,58,237,0.35),transparent_60%),radial-gradient(ellipse_at_bottom_right,rgba(6,182,212,0.22),transparent_55%)]" />
      <header className="safe-area-top relative z-10 flex items-center justify-between px-4 pt-3">
        <button onClick={() => setPanel(true)} aria-label="Chats and settings" className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10"><Menu className="h-4 w-4" /></button>
        <h1 className="bg-gradient-to-r from-cyan-300 via-violet-300 to-fuchsia-300 bg-clip-text text-lg font-black tracking-[0.35em] text-transparent">AURORA</h1>
        {signedIn ? <div className="flex items-center gap-2">
            <CreditsBadge onClick={() => setPlansFor({})} />
            <button onClick={() => setPlansFor({})} className="flex items-center gap-1 rounded-full bg-white/10 px-3 py-1.5 text-xs font-semibold"><Sparkles className="h-3.5 w-3.5 text-fuchsia-300" />{mine && mine.plan !== "free" ? mine.name : "Upgrade"}</button>
            {mine?.admin && <button onClick={() => setScreen("admin")} aria-label="Admin" className="flex h-9 w-9 items-center justify-center rounded-full bg-emerald-400/20"><ShieldCheck className="h-4 w-4 text-emerald-300" /></button>}
            <button onClick={() => setScreen("settings")} aria-label="Settings" className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10"><Cog className="h-4 w-4" /></button></div>
          : <button onClick={() => needSignIn("")} className="flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 text-xs"><LogIn className="h-3.5 w-3.5" />Sign in</button>}
      </header>
      <main className="relative z-10 flex flex-1 flex-col items-center justify-center gap-5 px-6 text-center">
        <button onClick={() => setOpen(true)} aria-label="Open Aurora" className="rounded-full active:scale-95"><AuroraAura size={210} /></button>
        <p className="text-sm text-white/70">{signedIn ? `Hi ${name}. Tap Aurora to chat, or talk to her hands-free.` : "Ask Aurora 2 free questions every 3 hours, no account needed. Sign in free for more."}</p>
        <div className="flex flex-wrap justify-center gap-2">
          <button onClick={() => setOpen(true)} className="flex items-center gap-1.5 rounded-full bg-gradient-to-r from-cyan-400 to-fuchsia-500 px-4 py-2 text-sm font-semibold text-black"><MessageCircle className="h-4 w-4" />Chat</button>
          <button onClick={() => signedIn ? window.dispatchEvent(new Event("aurora:voice")) : needSignIn("Sign in to talk to Aurora in Voice mode.")} className="flex items-center gap-1.5 rounded-full bg-gradient-to-r from-emerald-300 to-cyan-400 px-4 py-2 text-sm font-bold text-black"><Mic className="h-4 w-4" />Voice mode</button>
          <button onClick={openCode} className="flex items-center gap-1.5 rounded-full bg-white/10 px-4 py-2 text-sm font-semibold"><Code2 className="h-4 w-4" />Aura Code</button>
          <button onClick={openWorkspace} className="flex items-center gap-1.5 rounded-full bg-white/10 px-4 py-2 text-sm font-semibold"><FolderKanban className="h-4 w-4" />Workspace</button>
          <button onClick={() => signedIn ? navigate("/video-studio") : needSignIn("Sign in to use Video Studio: edit videos with text, captions, music, effects and AI.")} className="flex items-center gap-1.5 rounded-full bg-gradient-to-r from-violet-400 to-fuchsia-500 px-4 py-2 text-sm font-semibold text-black"><Clapperboard className="h-4 w-4" />Video Studio</button>
        </div>
        {mine?.blocked && <p role="alert" className="max-w-sm rounded-2xl border border-rose-400/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-100"><Ban className="mr-1 inline h-3.5 w-3.5" />{blockedText()}</p>}
        <a href={PRIMEGRAM} className="text-xs text-white/50 underline">Open Primegram X</a>
      </main>

      <PrimeAIChat key={`${chat.key}-${signedIn}`} open={open} onClose={() => setOpen(false)} onOpen={() => setOpen(true)}
        chatId={chat.id} initial={chat.initial} guest={!signedIn} onNeedSignIn={needSignIn} onNeedPlan={needPlan} onMenu={() => setPanel(true)} onNew={startNew} firstName={signedIn ? name.split(/[\s@]/)[0] : undefined}
        project={chat.project} onOpenProject={() => { setProjectsAt(chat.project?.id ?? null); setScreen("projects"); }}
        onSaved={(id) => void onSaved(id)} onAllModels={() => { setModelsFocus(true); setScreen("settings"); }}
        onBranch={(id, msgs) => { const project = chat.project; if (project) void setChatProject(id, project.id).then(() => refresh()); setChat((c) => ({ id, initial: msgs, key: c.key + 1, project })); setOpen(true); }} />
      {signedIn && <AuroraVoiceHost />}

      <Sidebar open={panel} onClose={() => setPanel(false)} signedIn={signedIn} name={name} avatar={avatar} chats={chats} loading={loadingChats} activeId={chat.id}
        onNew={startNew} onPick={(id, pid) => void pick(id, pid)} onSignIn={() => { setPanel(false); needSignIn(""); }}
        onRename={async (id, t) => { if (await renameChat(id, t)) void refresh(); else toast.error("Couldn't rename it"); }}
        onPin={async (id, pin) => { try { await pinChat(id, pin); void refresh(); } catch (e) { toast.error(e instanceof Error ? e.message : "Couldn't change that pin"); } }}
        onDelete={async (id) => { if (await deleteChat(id)) { if (id === chat.id) startNew(); void refresh(); } else toast.error("Couldn't delete it"); }}
        onSettings={() => { setPanel(false); setScreen("settings"); }} onCode={openCode} onWorkspace={openWorkspace} onConnectors={() => { setPanel(false); setScreen("connectors"); }}
        onAdmin={mine?.admin ? () => { setPanel(false); setScreen("admin"); } : undefined}
        onStudio={() => { setPanel(false); navigate("/studio"); }} studioLocked={!studioOpen}
        onProjects={() => { setPanel(false); setProjectsAt(null); setScreen("projects"); }} projectName={(id) => projects?.find((p) => p.id === id)?.name} />

      <Suspense fallback={null}>
        {screen === "settings" && <Settings focusModels={modelsFocus} onConnectors={() => setScreen("connectors")} onAdmin={() => setScreen("admin")} onPlans={() => setPlansFor({})} onNeedPlan={needPlan} onClose={() => { setModelsFocus(false); setScreen(""); }} onSignIn={() => { setScreen(""); needSignIn(""); }} onCode={() => setScreen("code")} onChatsCleared={() => { startNew(); void refresh(); }} onHistory={() => setShowHistory(true)} />}
        {screen === "admin" && signedIn && <Admin onClose={() => setScreen("")} />}
        {screen === "connectors" && (signedIn ? <Connectors onClose={() => setScreen("")} onNeedPlan={needPlan} onSignIn={() => { setScreen(""); needSignIn("Sign in to connect your apps."); }} />
          : <SignInFirst onClose={() => setScreen("")} onSignIn={() => { setScreen(""); needSignIn("Sign in to connect Gmail, Google Calendar, GitHub and more."); }} />)}
        {screen === "workspace" && signedIn && <Workspace onClose={() => setScreen("")} onNeedPlan={needPlan} onOpenConnectors={() => setScreen("connectors")} onOpenAuraCode={() => setScreen("code")} />}
        {screen === "projects" && signedIn && <Projects onClose={() => setScreen("")} chats={chats} openId={projectsAt} onNewChat={startInProject} onPick={(id) => void pick(id)} onChanged={() => void refreshProjects()} />}
        {screen === "code" && signedIn && <AuraCode onClose={() => setScreen("")} onNeedPlan={needPlan} />}
        {showHistory && signedIn && <PaymentHistory onClose={() => setShowHistory(false)} />}
        {plansFor && <Plans {...plansFor} signedIn={signedIn} onHistory={signedIn ? () => setShowHistory(true) : undefined} onClose={() => setPlansFor(null)} onSignIn={() => { setPlansFor(null); needSignIn("Sign in with your Primegram X account to choose a plan."); }} />}
      </Suspense>
      {signIn !== null && <SignIn reason={signIn || undefined} onClose={() => setSignIn(null)} />}
    </div>
  );
};

const App = () => (
  <BrowserRouter basename="/ai">
    <AuthProvider>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/studio" element={<Suspense fallback={null}><Studio /></Suspense>} />
        <Route path="/studio/:projectId" element={<Suspense fallback={null}><Studio /></Suspense>} />
        <Route path="/video-studio" element={<Suspense fallback={null}><StudioRoute page="home" /></Suspense>} />
        <Route path="/video-studio/:projectId" element={<Suspense fallback={null}><StudioRoute page="editor" /></Suspense>} />
        <Route path="/assistant" element={<Suspense fallback={null}><AssistantOverlay /></Suspense>} />
        <Route path="*" element={<ToPrimegram />} />
      </Routes>
      <Toaster theme="dark" position="top-center" richColors />
    </AuthProvider>
  </BrowserRouter>
);
export default App;
