import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Code2, FolderKanban, FolderOpen, LogIn, Plug, ShieldCheck, MessageSquarePlus, Pencil, Pin, PinOff, Search, Settings as Cog, Trash2, X, Loader2, AudioWaveform, Lock } from "lucide-react";
import { searchChats, type ChatHit, type ChatSummary } from "./chatApi";

type Props = {
  open: boolean; onClose: () => void;
  signedIn: boolean; name: string; avatar?: string;
  chats: ChatSummary[]; loading: boolean; activeId: string;
  onNew: () => void; onPick: (id: string, project?: string | null) => void; onRename: (id: string, title: string) => void; onDelete: (id: string) => void;
  onPin?: (id: string, pin: boolean) => void;
  onSettings: () => void; onCode: () => void; onWorkspace?: () => void; onSignIn: () => void; onAdmin?: () => void; onConnectors: () => void;
  /** Astria Studio: opens for Pro and above; Free and Lite see its locked preview */
  onStudio: () => void; studioLocked: boolean;
  /** Aurora AI 3.8: Projects (chats with shared instructions and files), and each chat's project name */
  onProjects?: () => void; projectName?: (id: string) => string | undefined;
};

const group = (iso: string) => {
  const d = new Date(iso), now = new Date();
  const days = Math.floor((new Date(now.toDateString()).getTime() - new Date(d.toDateString()).getTime()) / 86400000);
  return days <= 0 ? "Today" : days === 1 ? "Yesterday" : days < 7 ? "This week" : days < 30 ? "This month" : "Older";
};

/** The side panel: new chat, your saved chats, Aura Code and Settings. */
const Sidebar = (p: Props) => {
  const [q, setQ] = useState("");
  // Aurora AI 3.8: words inside the chats too, not only their titles (the server searches every saved message)
  const [hits, setHits] = useState<ChatHit[] | null>(null);
  const [searching, setSearching] = useState(false);
  useEffect(() => {
    const t = q.trim();
    if (!p.signedIn || t.length < 2) { setHits(null); setSearching(false); return; }
    setSearching(true);
    let live = true;
    const h = window.setTimeout(() => {
      searchChats(t).then((r) => { if (live) setHits(r); }).catch(() => { if (live) setHits(null); }).finally(() => { if (live) setSearching(false); });
    }, 350);
    return () => { live = false; window.clearTimeout(h); };
  }, [q, p.signedIn]);
  const groups = useMemo(() => {
    const out: [string, ChatSummary[]][] = [];
    for (const c of p.chats.filter((c) => c.title.toLowerCase().includes(q.toLowerCase()))) {
      const g = c.pinned ? "Pinned" : group(c.updated_at); const last = out[out.length - 1];
      if (last && last[0] === g) last[1].push(c); else out.push([g, [c]]);
    }
    return out;
  }, [p.chats, q]);
  const item = "flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm hover:bg-white/10";
  return (
    <AnimatePresence>
      {p.open && (
        <>
          <motion.div key="scrim" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={p.onClose} className="fixed inset-0 z-[90] bg-black/60" />
          <motion.aside key="panel" initial={{ x: "-100%" }} animate={{ x: 0 }} exit={{ x: "-100%" }} transition={{ type: "spring", stiffness: 380, damping: 36 }}
            aria-label="Chats and settings" className="safe-area-top fixed inset-y-0 left-0 z-[91] flex w-[min(20rem,86vw)] flex-col bg-[#0d0b24] text-white shadow-2xl">
            <div className="flex items-center justify-between px-3 pt-3">
              <span className="bg-gradient-to-r from-cyan-300 via-violet-300 to-fuchsia-300 bg-clip-text text-sm font-black tracking-[0.3em] text-transparent">AURORA</span>
              <button onClick={p.onClose} aria-label="Close" className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10"><X className="h-4 w-4" /></button>
            </div>
            <div className="space-y-1 px-2 pt-3">
              <button onClick={p.onNew} className={item}><MessageSquarePlus className="h-4 w-4 text-cyan-300" />New chat</button>
              <button onClick={p.signedIn ? p.onConnectors : p.onSignIn} className={item}><Plug className="h-4 w-4 text-cyan-300" />Connectors<span className="ml-auto rounded-full bg-cyan-500/20 px-2 text-[10px] text-cyan-100">Gmail, Calendar…</span></button>
              <button onClick={p.onStudio} className={item}><AudioWaveform className="h-4 w-4 text-amber-300" />Astria Studio<span className="ml-auto flex items-center gap-1 rounded-full bg-amber-500/20 px-2 text-[10px] text-amber-100">{p.studioLocked && <Lock className="h-2.5 w-2.5" />}PRO</span></button>
              {p.onProjects && <button onClick={p.signedIn ? p.onProjects : p.onSignIn} className={item}><FolderOpen className="h-4 w-4 text-cyan-300" />Projects<span className="ml-auto rounded-full bg-cyan-500/20 px-2 text-[10px] text-cyan-100">Files and instructions</span></button>}
              {p.onWorkspace && <button onClick={p.onWorkspace} className={item}><FolderKanban className="h-4 w-4 text-cyan-300" />Workspace<span className="ml-auto rounded-full bg-cyan-500/20 px-2 text-[10px] text-cyan-100">Code with Aurora</span></button>}
              <button onClick={p.onCode} className={item}><Code2 className="h-4 w-4 text-fuchsia-300" />Aura Code<span className="ml-auto rounded-full bg-fuchsia-500/20 px-2 text-[10px] text-fuchsia-200">GitHub</span></button>
              {p.onAdmin && <button onClick={p.onAdmin} className={item}><ShieldCheck className="h-4 w-4 text-emerald-300" />Admin</button>}
            </div>
            <div className="mt-2 flex min-h-0 flex-1 flex-col border-t border-white/10 pt-2">
              {p.signedIn ? (
                <>
                  <label className="mx-3 mb-2 flex items-center gap-2 rounded-xl bg-white/10 px-3 py-1.5"><Search className="h-3.5 w-3.5 text-white/50" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search chats and messages" className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-white/40" /></label>
                  <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
                    {p.loading && <div className="flex justify-center py-4"><Loader2 className="h-4 w-4 animate-spin text-white/60" /></div>}
                    {!p.loading && !p.chats.length && <p className="px-3 py-4 text-xs text-white/50">Your chats will appear here. Turn saving on or off in Settings.</p>}
                    {hits !== null && (() => {
                      const titles = new Set(groups.flatMap(([, l]) => l.map((c) => c.id)));
                      const more = hits.filter((h) => !titles.has(h.id));
                      return (
                        <div className="mb-2">
                          <p className="flex items-center gap-1 px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-white/40">In your messages{searching && <Loader2 className="h-3 w-3 animate-spin" />}</p>
                          {!more.length && !searching && <p className="px-3 py-1 text-xs text-white/40">{groups.length ? "No other chats have these words." : "No chats have these words."}</p>}
                          {more.map((h) => (
                            <button key={h.id} onClick={() => p.onPick(h.id, h.project ?? null)} className={`block w-full rounded-xl px-3 py-2 text-left ${h.id === p.activeId ? "bg-white/10" : "hover:bg-white/5"}`}>
                              <span className="block truncate text-sm">{h.title}</span>
                              {h.snippet && <span className="line-clamp-2 block text-[11px] text-white/50">…{h.snippet.trim()}…</span>}
                            </button>
                          ))}
                        </div>
                      );
                    })()}
                    {groups.map(([g, list]) => (
                      <div key={g} className="mb-2">
                        <p className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-white/40">{g}</p>
                        {list.map((c) => (
                          <div key={c.id} className={`group flex items-center rounded-xl ${c.id === p.activeId ? "bg-white/10" : "hover:bg-white/5"}`}>
                            <button onClick={() => p.onPick(c.id, c.project ?? null)} className="min-w-0 flex-1 truncate px-3 py-2 text-left text-sm">{c.title}{c.project && p.projectName?.(c.project) ? <span className="ml-1.5 rounded-full bg-cyan-400/15 px-1.5 py-0.5 text-[9px] text-cyan-100">{p.projectName(c.project)}</span> : null}</button>
                            {p.onPin && <button onClick={() => p.onPin!(c.id, !c.pinned)} aria-label={c.pinned ? `Unpin ${c.title}` : `Pin ${c.title}`} className={`p-1.5 hover:text-white ${c.pinned ? "text-cyan-300" : "text-white/40"}`}>{c.pinned ? <PinOff className="h-3.5 w-3.5" /> : <Pin className="h-3.5 w-3.5" />}</button>}
                            <button onClick={() => { const t = window.prompt("Rename chat", c.title); if (t?.trim()) p.onRename(c.id, t.trim()); }} aria-label={`Rename ${c.title}`} className="p-1.5 text-white/40 hover:text-white"><Pencil className="h-3.5 w-3.5" /></button>
                            <button onClick={() => { if (window.confirm(`Delete “${c.title}”?`)) p.onDelete(c.id); }} aria-label={`Delete ${c.title}`} className="p-1.5 pr-2 text-white/40 hover:text-rose-300"><Trash2 className="h-3.5 w-3.5" /></button>
                          </div>
                        ))}
                      </div>
                    ))}
                  </div>
                </>
              ) : (
                <div className="flex-1 px-4 py-4 text-sm text-white/70">
                  <p>Sign in with your free Primegram X account to keep your chats, talk to Aurora, have her create images and songs, and use Aura Code.</p>
                  <button onClick={p.onSignIn} className="mt-3 flex items-center gap-2 rounded-full bg-gradient-to-r from-cyan-400 to-fuchsia-500 px-4 py-2 text-sm font-bold text-black"><LogIn className="h-4 w-4" />Sign in</button>
                </div>
              )}
            </div>
            <div className="safe-area-bottom border-t border-white/10 p-2">
              <button onClick={p.onSettings} className={item}>
                {p.avatar ? <img src={p.avatar} alt="" className="h-7 w-7 rounded-full object-cover" /> : <span className="flex h-7 w-7 items-center justify-center rounded-full bg-white/10 text-xs font-bold">{p.name.slice(0, 1).toUpperCase()}</span>}
                <span className="min-w-0 flex-1 truncate">{p.name}</span><Cog className="h-4 w-4 text-white/60" />
              </button>
            </div>
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
};
export default Sidebar;
