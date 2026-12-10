// Contact or group info: opened by tapping the chat header. Mute, pin, shared media, members, block and report.
import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowLeft, Ban, Bell, Check, Copy, Flag, Link2, Lock, LogOut, Pencil, Pin, RefreshCw, Share2, ShieldCheck, ShieldOff, Download, Image as ImageIcon, Star, Timer, UserMinus, UserPlus } from "lucide-react";
import { backend } from "../lib/backend";
import { chatFace, isAdmin, myRow, useApp } from "../lib/ctx";
import type { Conversation, Member, Message, Profile } from "../lib/types";
import { lastSeen } from "../lib/util";
import { Avatar, Button, IconButton, SOFT, Sheet } from "./ui";
import { Row, useChatFlags } from "./ChatActions";
import { useMediaUrl } from "./Bubble";
import { Toggle } from "../screens/SettingsTab";
import { StarredSheet } from "./StarredSheet";
import { preview } from "../lib/preview";
import { setWallpaper, useWallpaper, wallpaperStyle, WALLPAPERS } from "../lib/wallpaper";

/** WhatsApp's disappearing-message timers. */
export const DISAPPEAR_OPTIONS: { secs: number | null; label: string }[] = [
  { secs: 86400, label: "24 hours" },
  { secs: 604800, label: "7 days" },
  { secs: 7776000, label: "90 days" },
  { secs: null, label: "Off" },
];
export const disappearLabel = (secs?: number | null) => DISAPPEAR_OPTIONS.find((o) => o.secs === (secs ?? null))?.label ?? "Off";

const REASONS = ["Spam", "Harassment or bullying", "Scam or fraud", "Inappropriate content", "Pretending to be someone else"];

export function ChatInfo({ conv, messages, open, onClose, onJump }: { conv: Conversation; messages: Message[]; open: boolean; onClose(): void; onJump(id: string): void }) {
  const { me, online, blocked, refreshBlocked, refresh, toast, openChat } = useApp();
  const face = chatFace(conv, me.id);
  const mine = myRow(conv, me.id);
  const admin = isAdmin(conv, me.id);
  const other = face.other;
  const isBlocked = !!other && blocked.has(other.id);
  const setFlags = useChatFlags();
  const [renaming, setRenaming] = useState(false);
  const [title, setTitle] = useState(conv.title ?? "");
  const [adding, setAdding] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [inviting, setInviting] = useState(false);
  const [managing, setManaging] = useState<Member | null>(null);
  const [code, setCode] = useState<string | null>(null);
  const [showCode, setShowCode] = useState(false);
  const [timer, setTimer] = useState(false);
  const [starred, setStarred] = useState(false);
  const [papering, setPapering] = useState(false);
  const wallpaper = useWallpaper(conv.id);

  /** Saves the loaded messages as a text file, like WhatsApp's "Export chat" without media. */
  const exportChat = () => {
    const name = (id: string) => (id === me.id ? me.display_name : (conv.members.find((x) => x.user_id === id)?.profile?.display_name ?? "Someone"));
    const lines = messages
      .filter((m) => !m.pending && !m.deleted_at)
      .map((m) => {
        const at = new Date(m.created_at).toLocaleString();
        if (m.kind === "system") return `[${at}] ${name(m.sender_id)} ${m.body ?? ""}`;
        const text = m.kind === "text" && !m.media_meta.poll && !m.media_meta.contact && !m.media_meta.location ? (m.body ?? "") : preview(m);
        return `[${at}] ${name(m.sender_id)}: ${text}`;
      });
    const file = new Blob([`Aurora Chat with ${face.name}\n\n${lines.join("\n")}\n`], { type: "text/plain;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(file);
    a.download = `Aurora Chat - ${face.name.replace(/[\\/:*?"<>|]/g, "")}.txt`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    toast(`Exported ${lines.length} messages`);
  };
  useEffect(() => {
    if (open && !conv.is_group) void backend.safetyCode(conv.id).then(setCode);
  }, [open, conv.id, conv.is_group]);
  const media = useMemo(() => messages.filter((m) => (m.kind === "image" || m.kind === "video") && !m.deleted_at && m.media_path && !m.media_meta.view_once).reverse(), [messages]);
  const roleOrder = { owner: 0, admin: 1 } as Record<string, number>;
  const members = [...conv.members].sort((a, b) => (roleOrder[a.role] ?? 2) - (roleOrder[b.role] ?? 2));

  useEffect(() => setTitle(conv.title ?? ""), [conv.title]);

  const act = async (fn: () => Promise<void>, done?: string) => {
    try {
      await fn();
      refresh();
      if (done) toast(done);
    } catch (e) {
      toast((e as Error).message);
    }
  };

  const toggleBlock = () =>
    other &&
    act(async () => {
      if (isBlocked) await backend.unblock(other.id);
      else await backend.block(other.id);
      refreshBlocked();
    }, isBlocked ? `${other.display_name} unblocked` : `${other.display_name} blocked`);

  return (
    <AnimatePresence>
      {open && (
        <motion.div initial={{ x: "100%" }} animate={{ x: 0 }} exit={{ x: "100%" }} transition={SOFT} className="absolute inset-0 z-40 flex flex-col bg-obsidian">
          <div className="safe-top px-2.5 pt-2.5">
            <div className="glass flex h-[60px] items-center gap-2 rounded-[26px] pl-1 pr-3">
              <IconButton label="Back" onClick={onClose}>
                <ArrowLeft size={21} />
              </IconButton>
              <p className="font-semibold">{conv.is_group ? "Group info" : "Contact info"}</p>
            </div>
          </div>
          <div className="flex-1 space-y-4 overflow-y-auto px-3 pb-10 pt-6 no-scrollbar">
            <div className="flex flex-col items-center text-center">
              <Avatar name={face.name} color={face.color} size={104} group={conv.is_group} src={face.avatar} online={!!other && online.has(other.id)} />
              {renaming ? (
                <form
                  className="mt-3 flex w-full max-w-xs items-center gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (title.trim()) void act(() => backend.renameGroup(conv.id, title.trim()), "Group renamed");
                    setRenaming(false);
                  }}
                >
                  <input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} className="glass-soft h-11 flex-1 rounded-2xl px-3" />
                  <button type="submit" aria-label="Save name" className="grid h-11 w-11 place-items-center rounded-full bg-crimson text-white">
                    <Check size={19} />
                  </button>
                </form>
              ) : (
                <h2 className="mt-3 flex items-center gap-2 text-2xl font-semibold tracking-tight">
                  {face.name}
                  {conv.is_group && admin && (
                    <button onClick={() => setRenaming(true)} aria-label="Rename group" className="text-white/50 hover:text-white">
                      <Pencil size={17} />
                    </button>
                  )}
                </h2>
              )}
              <p className="mt-1 text-sm text-white/55">
                {conv.is_group
                  ? `Group · ${conv.members.length} members`
                  : [other?.username && `@${other.username}`, other && (online.has(other.id) ? "online" : !other.hide_last_seen && lastSeen(other.last_seen))].filter(Boolean).join(" · ")}
              </p>
              {!conv.is_group && other?.about && <p className="mt-3 max-w-sm text-[14px] text-white/75">{other.about}</p>}
            </div>

            <div className="glass divide-y divide-white/[0.06] overflow-hidden rounded-[24px]">
              <Toggle icon={<Bell size={19} className="text-gold-glow" />} label="Mute notifications" on={!!mine?.muted} onChange={(v) => void setFlags(conv, { muted: v })} />
              <Toggle icon={<Pin size={19} className="text-gold-glow" />} label="Pin chat" on={!!mine?.pinned} onChange={(v) => void setFlags(conv, { pinned: v })} />
              {backend.v3 && (
                <>
                  <Row
                    icon={<Timer size={19} />}
                    label="Disappearing messages"
                    hint={disappearLabel(conv.disappear_after)}
                    onClick={() => (conv.is_group && !admin ? toast("Only group admins can change this") : setTimer(true))}
                  />
                  <Row icon={<Star size={19} />} label="Starred messages" onClick={() => setStarred(true)} />
                </>
              )}
              <Row icon={<ImageIcon size={19} />} label="Wallpaper" hint={WALLPAPERS.find((w) => w.id === wallpaper)?.label} onClick={() => setPapering(true)} />
              <Row icon={<Download size={19} />} label="Export chat" onClick={exportChat} />
            </div>

            {!conv.is_group && (
              <div className="glass overflow-hidden rounded-[24px]">
                <Row
                  icon={<Lock size={19} />}
                  label={code ? "Encryption" : "Encryption not set up"}
                  hint={code ? (showCode ? "Hide code" : "Verify") : undefined}
                  onClick={() => code && setShowCode(!showCode)}
                />
                <p className="px-4 pb-3 text-[12.5px] text-white/50">
                  {code
                    ? "Messages are end-to-end encrypted. Compare this code with the other person's phone to check no one is in between."
                    : "Once both of you open the latest Aurora Chat, new messages here are end-to-end encrypted."}
                </p>
                {showCode && code && <p className="px-4 pb-4 text-center font-mono text-[15px] leading-7 tracking-wider text-gold-glow">{code}</p>}
              </div>
            )}

            {media.length > 0 && (
              <div className="glass rounded-[24px] p-4">
                <p className="mb-3 text-sm font-semibold text-white/70">Media · {media.length}</p>
                <div className="grid grid-cols-4 gap-1.5">
                  {media.slice(0, 12).map((m) => (
                    <Thumb key={m.id} m={m} />
                  ))}
                </div>
              </div>
            )}

            {conv.is_group && (
              <div className="glass overflow-hidden rounded-[24px]">
                <p className="px-4 pb-1 pt-4 text-sm font-semibold text-white/70">{conv.members.length} members</p>
                {admin && <Row icon={<UserPlus size={19} />} label="Add members" onClick={() => setAdding(true)} />}
                {admin && <Row icon={<Link2 size={19} />} label="Invite via link" onClick={() => setInviting(true)} />}
                {members.map((m) => (
                  <div key={m.user_id} className="flex items-center gap-3 px-4 py-2.5">
                    <Avatar name={m.profile?.display_name ?? "?"} color={m.profile?.accent_color} size={40} src={m.profile?.avatar_url} online={online.has(m.user_id)} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">{m.user_id === me.id ? "You" : (m.profile?.display_name ?? "Unknown")}</p>
                      {m.profile?.about && <p className="truncate text-xs text-white/45">{m.profile.about}</p>}
                    </div>
                    {(m.role === "owner" || m.role === "admin") && <span className="rounded-full bg-gold/15 px-2 py-0.5 text-[11px] font-semibold text-gold-glow">Group admin</span>}
                    {admin && m.user_id !== me.id && m.role !== "owner" && (
                      <button
                        aria-label={`Manage ${m.profile?.display_name ?? "member"}`}
                        onClick={() => setManaging(m)}
                        className="grid h-9 w-9 place-items-center rounded-full text-white/60 hover:bg-white/10"
                      >
                        <span className="text-lg leading-none">⋯</span>
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}

            <div className="glass divide-y divide-white/[0.06] overflow-hidden rounded-[24px]">
              {other && <Row icon={<Ban size={19} />} label={isBlocked ? `Unblock ${other.display_name}` : `Block ${other.display_name}`} danger={!isBlocked} onClick={() => void toggleBlock()} />}
              {other && <Row icon={<Flag size={19} />} label={`Report ${other.display_name}`} danger onClick={() => setReporting(true)} />}
              {conv.is_group && (
                <Row
                  icon={<LogOut size={19} />}
                  label="Exit group"
                  danger
                  onClick={() =>
                    void act(async () => {
                      await backend.leaveGroup(conv.id);
                      onClose();
                      openChat(null);
                    }, "You left the group")
                  }
                />
              )}
            </div>
          </div>
          <Sheet open={timer} onClose={() => setTimer(false)} title="Disappearing messages">
            <p className="mb-3 text-[13px] text-white/55">
              New messages in this chat disappear for everyone after the time you pick. Messages already sent stay.
            </p>
            <div className="glass-soft divide-y divide-white/[0.06] overflow-hidden rounded-[20px]">
              {DISAPPEAR_OPTIONS.map((o) => (
                <button
                  key={o.label}
                  onClick={() => {
                    setTimer(false);
                    void act(() => backend.setDisappearing(conv.id, o.secs), o.secs ? `Disappearing messages: ${o.label}` : "Disappearing messages off");
                  }}
                  className="flex w-full items-center justify-between px-4 py-3.5 text-left"
                >
                  {o.label}
                  {(conv.disappear_after ?? null) === o.secs && <Check size={18} className="text-gold-glow" />}
                </button>
              ))}
            </div>
          </Sheet>
          <Sheet open={papering} onClose={() => setPapering(false)} title="Wallpaper">
            <p className="mb-3 text-[13px] text-white/55">Only you see this, on this device.</p>
            <div className="grid grid-cols-4 gap-2">
              {WALLPAPERS.map((w) => (
                <button
                  key={w.id}
                  onClick={() => setWallpaper(conv.id, w.id)}
                  aria-pressed={wallpaper === w.id}
                  className={`flex flex-col items-center gap-1 rounded-2xl p-1.5 text-[12px] ${wallpaper === w.id ? "bg-white/10 text-white" : "text-white/60"}`}
                >
                  <span className="relative block h-20 w-full overflow-hidden rounded-xl border border-white/10 bg-[#0b0b12]">
                    <span className="absolute inset-0" style={wallpaperStyle(w.id, face.color)} />
                    {wallpaper === w.id && <Check size={16} className="absolute right-1.5 top-1.5 text-gold-glow" />}
                  </span>
                  {w.label}
                </button>
              ))}
            </div>
          </Sheet>
          <StarredSheet open={starred} onClose={() => setStarred(false)} conv={conv.id} onPick={(m) => {
            setStarred(false);
            onJump(m.id);
          }} />
          <AddMembers conv={conv} open={adding} onClose={() => setAdding(false)} />
          <InviteSheet conv={conv} open={inviting} onClose={() => setInviting(false)} />
          <Sheet open={!!managing} onClose={() => setManaging(null)} title={managing?.profile?.display_name ?? "Member"}>
            {managing && (
              <div className="glass-soft divide-y divide-white/[0.06] overflow-hidden rounded-2xl">
                {managing.role === "admin" ? (
                  <Row
                    icon={<ShieldOff size={19} />}
                    label="Dismiss as admin"
                    onClick={() => {
                      const m = managing;
                      setManaging(null);
                      void act(() => backend.setRole(conv.id, m.user_id, "member"), `${m.profile?.display_name ?? "They"} is no longer an admin`);
                    }}
                  />
                ) : (
                  <Row
                    icon={<ShieldCheck size={19} />}
                    label="Make group admin"
                    onClick={() => {
                      const m = managing;
                      setManaging(null);
                      void act(() => backend.setRole(conv.id, m.user_id, "admin"), `${m.profile?.display_name ?? "They"} is now an admin`);
                    }}
                  />
                )}
                <Row
                  icon={<UserMinus size={19} />}
                  label="Remove from group"
                  danger
                  onClick={() => {
                    const m = managing;
                    setManaging(null);
                    void act(() => backend.removeMember(conv.id, m.user_id), `${m.profile?.display_name ?? "Member"} removed`);
                  }}
                />
              </div>
            )}
          </Sheet>
          {other && <ReportSheet person={other} open={reporting} onClose={() => setReporting(false)} />}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function Thumb({ m }: { m: Message }) {
  const url = useMediaUrl(m);
  return (
    <a href={url} target="_blank" rel="noreferrer" className="aspect-square overflow-hidden rounded-xl bg-white/[0.06]">
      {url && (m.kind === "image" ? <img src={url} alt="" className="h-full w-full object-cover" /> : <video src={url} muted className="h-full w-full object-cover" />)}
    </a>
  );
}

function InviteSheet({ conv, open, onClose }: { conv: Conversation; open: boolean; onClose(): void }) {
  const { toast } = useApp();
  const [link, setLink] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const load = async (reset = false) => {
    setBusy(true);
    try {
      setLink(backend.inviteLink(await backend.inviteCode(conv.id, reset)));
      if (reset) toast("Old link no longer works");
    } catch (e) {
      toast((e as Error).message);
      onClose();
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    if (open) void load();
    else setLink(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  return (
    <Sheet open={open} onClose={onClose} title="Invite via link">
      <p className="mb-3 text-sm text-white/55">Anyone with Aurora Chat can use this link to join {conv.title ?? "this group"}. Only share it with people you trust.</p>
      <div className="glass-soft mb-3 break-all rounded-2xl px-4 py-3 font-mono text-[13px] text-gold-glow">{link ?? "Making a link…"}</div>
      <div className="glass-soft divide-y divide-white/[0.06] overflow-hidden rounded-2xl">
        <Row
          icon={<Copy size={19} />}
          label="Copy link"
          onClick={() => {
            if (!link) return;
            void navigator.clipboard?.writeText(link);
            toast("Link copied");
          }}
        />
        {typeof navigator.share === "function" && (
          <Row icon={<Share2 size={19} />} label="Share link" onClick={() => link && void navigator.share({ title: conv.title ?? "Aurora Chat group", url: link }).catch(() => undefined)} />
        )}
        <Row icon={<RefreshCw size={19} />} label={busy ? "Working…" : "Reset link"} danger onClick={() => !busy && void load(true)} />
      </div>
    </Sheet>
  );
}

function AddMembers({ conv, open, onClose }: { conv: Conversation; open: boolean; onClose(): void }) {
  const { refresh, toast } = useApp();
  const [people, setPeople] = useState<Profile[]>([]);
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open) return;
    setPicked([]);
    const inGroup = new Set(conv.members.map((m) => m.user_id));
    void backend.knownProfiles().then((all) => setPeople(all.filter((p) => !inGroup.has(p.id))));
  }, [open, conv.members]);

  const add = async () => {
    setBusy(true);
    try {
      const refused = await backend.cannotAdd(picked);
      const { added, missing } = await backend.addMembers(conv.id, picked.filter((id) => !refused.includes(id)));
      refresh();
      const names = (ids: string[]) => ids.map((id) => people.find((p) => p.id === id)?.display_name.split(" ")[0]).join(", ");
      toast(
        refused.length
          ? `${names(refused)}'s privacy settings don't allow being added. Send them the invite link instead.`
          : missing.length
            ? `${names(missing)} must open Aurora Chat once before they can be added`
            : added.length
              ? `Added ${added.length}`
              : "Nobody new was added",
      );
      onClose();
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet open={open} onClose={onClose} title="Add members">
      {people.length === 0 ? (
        <p className="py-6 text-center text-sm text-white/50">Everyone you know is already in this group.</p>
      ) : (
        <div className="max-h-[50dvh] overflow-y-auto no-scrollbar">
          {people.map((p) => {
            const on = picked.includes(p.id);
            return (
              <button key={p.id} onClick={() => setPicked((x) => (on ? x.filter((y) => y !== p.id) : [...x, p.id]))} className="flex w-full items-center gap-3 rounded-2xl px-2 py-2 text-left hover:bg-white/[0.05]">
                <Avatar name={p.display_name} color={p.accent_color} size={42} src={p.avatar_url} />
                <div className="min-w-0 flex-1">
                  <p className="truncate">{p.display_name}</p>
                  {p.username && <p className="truncate text-xs text-white/45">@{p.username}</p>}
                </div>
                <span className={`grid h-6 w-6 place-items-center rounded-full border ${on ? "border-crimson bg-crimson" : "border-white/25"}`}>{on && <Check size={14} />}</span>
              </button>
            );
          })}
        </div>
      )}
      <Button onClick={() => void add()} disabled={!picked.length || busy} className="mt-4 w-full">
        {busy ? "Adding…" : picked.length ? `Add ${picked.length}` : "Pick people"}
      </Button>
    </Sheet>
  );
}

function ReportSheet({ person, open, onClose }: { person: Profile; open: boolean; onClose(): void }) {
  const { toast, refreshBlocked } = useApp();
  const [reason, setReason] = useState<string | null>(null);
  const [alsoBlock, setAlsoBlock] = useState(true);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) setReason(null);
  }, [open]);

  const send = async () => {
    if (!reason) return;
    setBusy(true);
    try {
      await backend.report(person.id, reason);
      if (alsoBlock) {
        await backend.block(person.id);
        refreshBlocked();
      }
      toast(alsoBlock ? "Reported and blocked" : "Report sent. Thanks for keeping Aurora safe.");
      onClose();
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet open={open} onClose={onClose} title={`Report ${person.display_name}?`}>
      <p className="mb-3 text-sm text-white/55">The Primegram safety team will review this account. {person.display_name.split(" ")[0]} won't be told who reported them.</p>
      <div className="glass-soft divide-y divide-white/[0.06] overflow-hidden rounded-2xl">
        {REASONS.map((r) => (
          <button key={r} onClick={() => setReason(r)} className="flex w-full items-center px-4 py-3 text-left hover:bg-white/[0.04]">
            <span className="flex-1">{r}</span>
            <span className={`grid h-5 w-5 place-items-center rounded-full border ${reason === r ? "border-crimson bg-crimson" : "border-white/25"}`}>{reason === r && <Check size={12} />}</span>
          </button>
        ))}
      </div>
      <div className="glass-soft mt-3 overflow-hidden rounded-2xl">
        <Toggle icon={<Ban size={18} className="text-red-300" />} label={`Also block ${person.display_name.split(" ")[0]}`} on={alsoBlock} onChange={setAlsoBlock} />
      </div>
      <Button variant="danger" onClick={() => void send()} disabled={!reason || busy} className="mt-4 w-full">
        {busy ? "Sending…" : "Report"}
      </Button>
    </Sheet>
  );
}
