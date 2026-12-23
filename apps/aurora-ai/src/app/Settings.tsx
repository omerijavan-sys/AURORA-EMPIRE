import { useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { ArrowLeft, Ban, Brain, History, Puzzle, ShieldCheck, Cpu, Cloud, Code2, Database, Download, Eye, Globe, Info, LogIn, LogOut, MapPin, Mic, Plug, Smartphone, Sparkles, Trash2, User, Wand2 } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import AuroraVoicePicker from "@/components/AuroraVoicePicker";
import AuroraPersonaCard from "@/components/AuroraPersonaCard";
import { setWakeEnabled, wakeEnabled } from "@/components/AuroraWake";
import { useMagic, setMagic } from "@/lib/magicMode";
import { resetSettings, setSettings, useSettings, type Lang, type Style } from "./settings";
import { clearChats, exportChats, getFreeLeft, refreshWeather } from "./chatApi";
import { getToken, setToken } from "./code/github";
import ModelPicker, { AllModels } from "./ModelPicker";
import { PluginList } from "./PluginsSheet";
import { setCodeModel, setModel, useChatModels, useCodeModel, useModel } from "./models";
import { blockedText, canUse, ksh, planName, usePlans, type PlanId } from "./plans";
import { UsageBar } from "./CreditsBar";
import { connectedNames } from "./connectors";

export const VERSION = "3.6";

const Section = ({ icon, title, children, note }: { icon: ReactNode; title: string; children: ReactNode; note?: string }) => (
  <section className="rounded-2xl bg-white/5 p-4">
    <h2 className="mb-1 flex items-center gap-2 text-sm font-semibold">{icon}{title}</h2>
    {note && <p className="mb-3 text-[11px] text-white/55">{note}</p>}
    <div className="space-y-3">{children}</div>
  </section>
);
const Toggle = ({ label, sub, checked, onChange, disabled }: { label: string; sub?: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) => (
  <label className={`flex items-center justify-between gap-3 text-sm ${disabled ? "opacity-50" : ""}`}>
    <span>{label}{sub && <span className="block text-[11px] text-white/55">{sub}</span>}</span>
    <button type="button" role="switch" aria-checked={checked} disabled={disabled} onClick={() => onChange(!checked)} className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${checked ? "bg-gradient-to-r from-cyan-400 to-fuchsia-500" : "bg-white/20"}`}>
      <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white transition-all ${checked ? "left-[1.375rem]" : "left-0.5"}`} />
    </button>
  </label>
);
const Choice = <T extends string>({ label, value, options, onChange }: { label: string; value: T; options: [T, string][]; onChange: (v: T) => void }) => (
  <label className="block text-sm">{label}
    <select value={value} onChange={(e) => onChange(e.target.value as T)} className="mt-1 w-full rounded-xl border border-white/15 bg-white/10 px-3 py-2 text-sm outline-none">
      {options.map(([v, l]) => <option key={v} value={v} className="bg-[#0d0b24]">{l}</option>)}
    </select>
  </label>
);
const area = "mt-1 w-full rounded-xl border border-white/15 bg-white/10 p-2 text-sm text-white outline-none placeholder:text-white/35 focus:border-cyan-300/70";
const linkBtn = "inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 text-xs font-semibold";

const download = (name: string, text: string, type: string) => {
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
};

/** Everything you can set in Aurora AI. */
const Settings = ({ onClose, onSignIn, onCode, onChatsCleared, onPlans, onNeedPlan, onAdmin, onHistory, onConnectors, focusModels = false }: {
  onConnectors: () => void;
  /** opened from the model picker's "See all models": start at All models */
  focusModels?: boolean;
  onAdmin: () => void; onClose: () => void; onSignIn: () => void; onCode: () => void; onChatsCleared: () => void;
  onPlans: () => void; onNeedPlan: (why: string, needs?: PlanId) => void; onHistory?: () => void;
}) => {
  const s = useSettings();
  const plans = usePlans(), mine = plans.mine, models = useChatModels();
  useEffect(() => { if (focusModels) setTimeout(() => document.getElementById("all-models")?.scrollIntoView({ behavior: "smooth", block: "start" }), 50); }, [focusModels]);
  const { user, signOut } = useAuth();
  const magic = useMagic();
  const model = useModel(), codeModel = useCodeModel();
  const [wake, setWake] = useState(wakeEnabled);
  const [speak, setSpeak] = useState(() => { try { return localStorage.getItem("aurora_voice") === "1"; } catch { return false; } });
  const [about, setAbout] = useState(s.about); const [instr, setInstr] = useState(s.instructions);
  const [github, setGithub] = useState(!!getToken());
  useEffect(() => { setAbout(s.about); setInstr(s.instructions); }, [s.about, s.instructions]);
  const name = (user?.user_metadata?.full_name as string | undefined) || user?.email || "";

  const exportAll = async (kind: "json" | "md") => {
    try {
      const data = await exportChats() as { title: string; updated_at: string; messages: { role: string; content: string }[] }[];
      if (!data?.length) { toast("You have no saved chats yet"); return; }
      if (kind === "json") download("aurora-chats.json", JSON.stringify(data, null, 2), "application/json");
      else download("aurora-chats.md", data.map((c) => `# ${c.title}\n_${new Date(c.updated_at).toLocaleString()}_\n\n${c.messages.map((m) => `**${m.role === "user" ? "You" : "Aurora"}:** ${m.content}`).join("\n\n")}`).join("\n\n---\n\n"), "text/markdown");
    } catch (e) { toast.error(e instanceof Error ? e.message : "Couldn't export"); }
  };

  return (
    <div className="fixed inset-0 z-[95] overflow-y-auto bg-[#07061a] text-white">
      <div className="safe-area-top sticky top-0 z-10 flex items-center gap-3 bg-[#07061a]/90 px-3 py-3 backdrop-blur">
        <button onClick={onClose} aria-label="Back" className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10"><ArrowLeft className="h-4 w-4" /></button>
        <h1 className="text-lg font-bold">Settings</h1>
      </div>
      <div className="mx-auto max-w-xl space-y-3 px-3 pb-10">
        <Section icon={<User className="h-4 w-4 text-cyan-300" />} title="Account">
          {user ? (
            <>
              <p className="text-sm">{name}<span className="block text-[11px] text-white/55">{user.email} · Primegram X account</span></p>
              <div className="flex flex-wrap gap-2">
                <a href="https://primegramx.co.ke/settings" target="_blank" rel="noreferrer" className={linkBtn}>Manage account on Primegram X</a>
                <button onClick={() => { if (window.confirm("Sign out of Aurora AI on this device?")) void signOut().then(onClose); }} className={linkBtn}><LogOut className="h-3.5 w-3.5" />Sign out</button>
              </div>
            </>
          ) : (
            <>
              <p className="text-sm text-white/80">You’re using the free tier: {getFreeLeft() ?? 2} of 2 questions left for the next 3 hours, text only, nothing saved, on Aurora Auto.</p>
              <button onClick={onSignIn} className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-cyan-400 to-fuchsia-500 px-4 py-2 text-sm font-bold text-black"><LogIn className="h-4 w-4" />Sign in or create a free account</button>
            </>
          )}
        </Section>

        <Section icon={<Sparkles className="h-4 w-4 text-fuchsia-300" />} title="Plan and usage" note="Every message uses credits. Plans are paid monthly by M-Pesa or card and don't renew on their own; top-ups never expire.">
          {user && mine ? <>
            {mine.blocked && <p role="alert" className="rounded-xl border border-rose-400/30 bg-rose-500/10 p-2 text-xs text-rose-100"><Ban className="mr-1 inline h-3.5 w-3.5" />{blockedText()}</p>}
            <p className="text-sm"><b>{mine.name}</b>{mine.price_kes ? ` · ${ksh(mine.price_kes)} a month` : ""}{mine.admin ? " · admin" : mine.plan !== "free" && mine.subscription_end_date ? <span className="block text-[11px] text-white/55">Paid until {new Date(mine.subscription_end_date).toLocaleDateString([], { day: "numeric", month: "short", year: "numeric" })}</span> : null}</p>
            <UsageBar mine={mine} />
            {onHistory && <button onClick={onHistory} className={linkBtn}><History className="h-3.5 w-3.5" />Payment history</button>}
          </> : <p className="text-sm text-white/80">{user ? "Loading your plan…" : "Without an account: 2 questions every 3 hours on Aurora Auto. Sign in free for 50 credits a day, or choose Lite, Pro, Ultra or Max."}</p>}
          <button onClick={user ? onPlans : onSignIn} className={linkBtn}><Sparkles className="h-3.5 w-3.5" />{user ? "See plans" : "Sign in to choose a plan"}</button>
        </Section>

        {user && mine?.admin && (
          <Section icon={<ShieldCheck className="h-4 w-4 text-emerald-300" />} title="Admin" note="Only Primegram X admins see this. Everything you do here is logged.">
            <p className="text-sm text-white/80">Give members plans, block or unblock them, reset their usage, and see members, payments and activity.</p>
            <button onClick={onAdmin} className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-emerald-300 to-cyan-400 px-4 py-2 text-sm font-bold text-black"><ShieldCheck className="h-4 w-4" />Open admin panel</button>
          </Section>
        )}

        <Section icon={<Cpu className="h-4 w-4 text-lime-300" />} title="Models" note="Each message uses credits: bigger models use more. The model picker shows your favourites; every model is under All models. Voice mode always uses Aurora Auto.">
          <div className="flex items-center justify-between gap-3 text-sm"><span>Chat model</span><ModelPicker value={model} onChange={setModel} guest={!user} onNeedSignIn={onSignIn} onNeedPlan={onNeedPlan} /></div>
          {user && <div className="flex items-center justify-between gap-3 text-sm"><span>Aura Code model</span><ModelPicker value={codeModel} onChange={setCodeModel} guest={false} onNeedPlan={onNeedPlan} label="Aura Code model" /></div>}
          <div id="all-models" className="scroll-mt-4 pt-1">
            <p className="mb-2 text-sm font-semibold">All models <span className="font-normal text-white/50">({models.length.toLocaleString("en-KE")}, grouped by maker)</span></p>
            <AllModels value={model} onChange={setModel} guest={!user} onNeedSignIn={onSignIn} onNeedPlan={onNeedPlan} />
          </div>
        </Section>

        <Section icon={<Wand2 className="h-4 w-4 text-fuchsia-300" />} title="Personalisation" note="Aurora follows these in every chat and in Voice mode.">
          <label className="block text-sm">What should Aurora know about you?
            <textarea rows={3} maxLength={600} value={about} onChange={(e) => setAbout(e.target.value)} onBlur={() => setSettings({ about })} placeholder="e.g. I'm a Form 4 student in Kisii and I love football." className={area} />
          </label>
          <label className="block text-sm">How should Aurora answer?
            <textarea rows={3} maxLength={600} value={instr} onChange={(e) => setInstr(e.target.value)} onBlur={() => setSettings({ instructions: instr })} placeholder="e.g. Use simple words and give examples. Call me Javan." className={area} />
          </label>
          <Choice<Style> label="Answer style" value={s.style} onChange={(v) => setSettings({ style: v })} options={[["default", "Aurora’s own"], ["concise", "Short and to the point"], ["detailed", "Detailed"], ["friendly", "Warm and casual"], ["professional", "Professional"]]} />
          <Choice<Lang> label="Language" value={s.language} onChange={(v) => setSettings({ language: v })} options={[["auto", "Same as I write"], ["en", "English"], ["sw", "Kiswahili"], ["sheng", "Sheng"]]} />
          <Toggle label="Magic mode" sub="Aurora gets silly and playful. Same as the wand in the chat." checked={magic} onChange={(v) => setMagic(v)} />
        </Section>

        {user && (
          <Section icon={<Brain className="h-4 w-4 text-violet-300" />} title="Memory" note="Shared with Aurora in Primegram X.">
            <AuroraPersonaCard />
          </Section>
        )}

        <Section icon={<Mic className="h-4 w-4 text-emerald-300" />} title="Voice">
          <Toggle label="Read answers aloud" sub="Spoken questions always get spoken answers." checked={speak} onChange={(v) => { setSpeak(v); try { localStorage.setItem("aurora_voice", v ? "1" : "0"); } catch { /* ignore */ } toast("Applies to the next chat you open"); }} />
          <Toggle label="“Hey Aurora”" sub={user ? "Say “Hey Aurora” while Aurora AI is open." : "Sign in to use it."} disabled={!user} checked={wake} onChange={async (v) => {
            if (v) { try { const st = await navigator.mediaDevices.getUserMedia({ audio: true }); st.getTracks().forEach((t) => t.stop()); } catch { toast.error("Allow the microphone to use Hey Aurora"); return; } }
            setWake(v); setWakeEnabled(v);
          }} />
          <AuroraVoicePicker />
        </Section>

        <Section icon={<Database className="h-4 w-4 text-amber-300" />} title="Chats and data">
          <Toggle label="Save my chats" sub={user ? "Kept on your Primegram X account so you can open them on any device." : "Sign in to save chats."} disabled={!user} checked={!!user && s.saveChats} onChange={(v) => setSettings({ saveChats: v })} />
          {user && <div className="flex flex-wrap gap-2">
            <button onClick={() => void exportAll("md")} className={linkBtn}><Download className="h-3.5 w-3.5" />Export as text</button>
            <button onClick={() => void exportAll("json")} className={linkBtn}><Download className="h-3.5 w-3.5" />Export as JSON</button>
            <button onClick={async () => { if (window.confirm("Delete all your saved Aurora AI chats? This can't be undone.")) { if (await clearChats()) { toast.success("All chats deleted"); onChatsCleared(); } else toast.error("Couldn't delete them"); } }} className={`${linkBtn} text-rose-300`}><Trash2 className="h-3.5 w-3.5" />Delete all chats</button>
          </div>}
          <button onClick={() => { if (window.confirm("Reset Aurora AI's settings on this device to how they started?")) { resetSettings(); toast.success("Settings reset"); } }} className={linkBtn}>Reset settings on this device</button>
        </Section>

        <Section icon={<Plug className="h-4 w-4 text-cyan-300" />} title="Connectors" note="Connect Aurora to other services. Each one is off until you turn it on.">
          <div className="flex items-center justify-between gap-3 text-sm">
            <span className="flex items-center gap-2"><Plug className="h-4 w-4" /><span>Your apps<span className="block text-[11px] text-white/55">Gmail, Google Calendar, GitHub, Google Drive, Slack, Notion and Discord. Aurora reads them in chat and asks before sending anything.{connectedNames().length ? ` Connected: ${connectedNames().join(", ")}.` : ""}</span></span></span>
            <button onClick={user ? onConnectors : onSignIn} className={linkBtn}>{user ? "Open" : "Sign in"}</button>
          </div>
          <div className="flex items-center justify-between gap-3 text-sm">
            <span className="flex items-center gap-2"><Code2 className="h-4 w-4" /><span>GitHub<span className="block text-[11px] text-white/55">{github ? "Connected. Aurora can code, commit, push and deploy in Aura Code." : "For Aura Code: Aurora codes in your repositories."}</span></span></span>
            {github ? <button onClick={() => { if (window.confirm("Disconnect GitHub on this device?")) { setToken(""); setGithub(false); } }} className={linkBtn}>Disconnect</button>
              : <button onClick={onCode} className={linkBtn}>Connect</button>}
          </div>
          <Toggle label="Location and weather" sub="Aurora knows roughly where you are and today’s weather, for local answers. Only on this device." checked={s.location} onChange={async (v) => {
            if (v && !(await refreshWeather(true))) { toast.error("Allow location for Aurora AI first"); return; }
            setSettings({ location: v });
          }} />
          <Toggle label="Primegram X" sub="Say “open messages”, “open sports” and more to jump into Primegram X." checked={s.primegram} onChange={(v) => setSettings({ primegram: v })} />
          <div className="flex items-start gap-2 text-sm"><Globe className="mt-0.5 h-4 w-4 shrink-0" /><span>Web search<span className="block text-[11px] text-white/55">Always on: Aurora looks up fresh news, scores and prices when your question needs it.</span></span></div>
          <div className="flex items-start gap-2 text-sm"><Cloud className="mt-0.5 h-4 w-4 shrink-0" /><span>Images and songs<span className="block text-[11px] text-white/55">Built in for signed-in accounts: ask “create an image of…” or “write a song about…”.</span></span></div>
        </Section>

        <Section icon={<Puzzle className="h-4 w-4 text-cyan-300" />} title="Plugins" note="Tools Aurora uses by herself when a question needs them: live rates and prices, exact sums, Wikipedia facts, word meanings, Bible verses and QR codes.">
          <PluginList guest={!user} onSignIn={onSignIn} />
        </Section>

        <Section icon={<Eye className="h-4 w-4 text-sky-300" />} title="Display and accessibility">
          <Choice label="Text size" value={s.textSize} onChange={(v) => setSettings({ textSize: v })} options={[["small", "Small"], ["normal", "Normal"], ["large", "Large"]]} />
          <Toggle label="Reduce motion" sub="Calmer animations." checked={s.reduceMotion} onChange={(v) => setSettings({ reduceMotion: v })} />
          <Toggle label="Enter sends the message" checked={s.enterToSend} onChange={(v) => setSettings({ enterToSend: v })} />
        </Section>

        <Section icon={<Info className="h-4 w-4 text-white/70" />} title="About">
          <p className="text-sm">Aurora AI {VERSION}<span className="block text-[11px] text-white/55">Aurora from Primegram X, by Aurora Empire. Free tier: 2 text questions every 3 hours without signing in. AI can make mistakes, so check anything important.</span></p>
          <div className="flex flex-wrap gap-2">
            <a href="https://primegramx.co.ke/privacy" target="_blank" rel="noreferrer" className={linkBtn}>Privacy</a>
            <a href="/terms.html" target="_blank" rel="noreferrer" className={linkBtn}>Terms</a>
            <a href="/store.html#ai" className={linkBtn}><Smartphone className="h-3.5 w-3.5" />Get the app</a>
            <a href="mailto:support@primegramx.co.ke?subject=Aurora%20AI" className={linkBtn}><MapPin className="hidden" />Report a problem</a>
          </div>
        </Section>
      </div>
    </div>
  );
};
export default Settings;
