// New chat: your Primegram people, search by name, contact matching and new groups.
import { useEffect, useState } from "react";
import { AtSign, BookUser, Check, Users } from "lucide-react";
import { backend } from "../lib/backend";
import { useApp } from "../lib/ctx";
import type { Profile } from "../lib/types";
import { toE164 } from "../lib/util";
import { Avatar, Button, Sheet, Spinner } from "./ui";
import { t } from "../lib/i18n";

type Step = "list" | "group" | "username" | "sync";

interface ContactsApi {
  select(props: string[], opts: { multiple: boolean }): Promise<{ tel?: string[] }[]>;
}

function PersonRow({ p, onClick, check }: { p: Profile; onClick(): void; check?: boolean }) {
  return (
    <button onClick={onClick} className="flex w-full items-center gap-3 rounded-2xl px-2 py-2 text-left hover:bg-white/5">
      <Avatar name={p.display_name} color={p.accent_color} size={44} src={p.avatar_url} />
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium">{p.display_name}</p>
        <p className="truncate text-xs text-white/45">
          {p.username ? `@${p.username}` : p.about}
          {p.mutual ? " · " + t("follows you") : ""}
        </p>
      </div>
      {check !== undefined && (
        <span className={`grid h-6 w-6 place-items-center rounded-full border ${check ? "led-crimson border-transparent" : "border-white/25"}`}>
          {check && <Check size={14} />}
        </span>
      )}
    </button>
  );
}

export function NewChatSheet({ open, onClose }: { open: boolean; onClose(): void }) {
  const { openChat, refresh, toast } = useApp();
  const [step, setStep] = useState<Step>("list");
  const [people, setPeople] = useState<Profile[]>([]);
  const [q, setQ] = useState("");
  const [numbers, setNumbers] = useState("");
  const [matches, setMatches] = useState<Profile[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [title, setTitle] = useState("");
  const [found, setFound] = useState<Profile[]>([]);

  useEffect(() => {
    if (!open) return;
    void backend.knownProfiles().then(setPeople);
    setStep("list");
    setMatches(null);
    setPicked(new Set());
  }, [open]);

  useEffect(() => {
    const s = q.trim();
    if (s.length < 2) {
      setFound([]);
      return;
    }
    const t = setTimeout(() => {
      backend.findPeople(s).then(setFound).catch(() => setFound([]));
    }, 250);
    return () => clearTimeout(t);
  }, [q]);

  const chatWith = async (p: Profile) => {
    const id = await backend.startDirect(p.id);
    refresh();
    onClose();
    setTimeout(() => openChat(id), 150);
  };

  const findFriends = async () => {
    setBusy(true);
    try {
      let list = numbers.split(/[\n,;]+/).map((s) => s.trim()).filter(Boolean).map((s) => toE164(s));
      const contacts = (navigator as Navigator & { contacts?: ContactsApi }).contacts;
      if (!list.length && contacts) {
        list = (await contacts.select(["tel"], { multiple: true })).flatMap((c) => c.tel ?? []).map((s) => toE164(s));
      }
      if (!list.length) {
        toast(t("Add some numbers first"));
        return;
      }
      setMatches(await backend.matchContacts(list));
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const createGroup = async () => {
    setBusy(true);
    try {
      const refused = await backend.cannotAdd([...picked]);
      const id = await backend.createGroup(title.trim(), [...picked]);
      refresh();
      if (refused.length) toast(refused.length === 1 ? t("1 person couldn't be added because of their privacy settings. Send them the group's invite link.") : t("{n} people couldn't be added because of their privacy settings. Send them the group's invite link.", { n: refused.length }));
      onClose();
      setTimeout(() => openChat(id), 150);
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet open={open} onClose={onClose} title={step === "group" ? t("New group") : t("New chat")}>
      {step === "list" && (
        <>
          <div className="mb-4 grid grid-cols-3 gap-2">
            {(
              [
                { m: "group", I: Users, t: t("New group") },
                { m: "username", I: AtSign, t: t("Search Primegram") },
                { m: "sync", I: BookUser, t: t("Find contacts") },
              ] as const
            ).map(({ m, I, t }) => (
              <button key={m} onClick={() => setStep(m)} className="glass-soft flex flex-col items-center gap-2 rounded-2xl py-3.5 text-xs font-medium">
                <I size={20} className="text-gold-glow" />
                {t}
              </button>
            ))}
          </div>
          <p className="mb-1 px-2 text-xs font-semibold uppercase tracking-wider text-white/40">{t("Your Primegram people")}</p>
          {people.map((p) => (
            <PersonRow key={p.id} p={p} onClick={() => void chatWith(p)} />
          ))}
          {!people.length && <p className="px-2 py-4 text-sm text-white/45">{t("Follow people on Primegram to see them here, or search by name.")}</p>}
        </>
      )}
      {step === "username" && (
        <div className="space-y-3">
          <div className="glass-soft flex h-12 items-center gap-2 rounded-2xl px-4">
            <AtSign size={17} className="text-gold" />
            <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("Search Primegram by name or @username")} className="flex-1 bg-transparent" />
          </div>
          {found.map((p) => (
            <PersonRow key={p.id} p={p} onClick={() => void chatWith(p)} />
          ))}
          {q.trim().length >= 2 && !found.length && <p className="px-2 text-sm text-white/45">{t("No one found on Primegram.")}</p>}
          <p className="text-xs text-white/45">{t("Anyone with a Primegram account can chat here — no phone number needed.")}</p>
        </div>
      )}
      {step === "sync" && (
        <div className="space-y-3">
          {matches ? (
            <>
              <p className="text-sm text-white/60">
                {matches.length === 1 ? t("1 of your contacts is on Aurora Chat.") : t("{n} of your contacts are on Aurora Chat.", { n: matches.length })}
              </p>
              {matches.map((p) => (
                <PersonRow key={p.id} p={p} onClick={() => void chatWith(p)} />
              ))}
              <Button variant="ghost" className="w-full" onClick={() => setMatches(null)}>
                {t("Check more numbers")}
              </Button>
            </>
          ) : (
            <>
              <textarea
                value={numbers}
                onChange={(e) => setNumbers(e.target.value)}
                rows={4}
                placeholder={"0712 345 678\n+254 722 000 111"}
                className="glass-soft w-full rounded-2xl p-3 text-sm placeholder:text-white/25"
              />
              <p className="text-xs text-white/45">
                {t("Numbers are SHA-256 hashed on this device. Only hashes are compared — raw numbers are never uploaded.")}
                {"contacts" in navigator ? " " + t("Leave empty to pick from your phone’s contacts.") : ""}
              </p>
              <Button className="w-full" disabled={busy} onClick={() => void findFriends()}>
                {busy ? <Spinner /> : t("Find friends")}
              </Button>
            </>
          )}
        </div>
      )}
      {step === "group" && (
        <div className="space-y-3">
          <input
            autoFocus
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={80}
            placeholder={t("Group name")}
            className="glass-soft h-12 w-full rounded-2xl px-4 placeholder:text-white/30"
          />
          <div className="max-h-[40dvh] overflow-y-auto no-scrollbar">
            {people.map((p) => (
              <PersonRow
                key={p.id}
                p={p}
                check={picked.has(p.id)}
                onClick={() =>
                  setPicked((s) => {
                    const n = new Set(s);
                    if (n.has(p.id)) n.delete(p.id);
                    else n.add(p.id);
                    return n;
                  })
                }
              />
            ))}
          </div>
          <Button className="w-full" disabled={!title.trim() || !picked.size || busy} onClick={() => void createGroup()}>
            {busy ? <Spinner /> : t("Create group") + (picked.size ? " · " + t("{n} members", { n: picked.size + 1 }) : "")}
          </Button>
        </div>
      )}
    </Sheet>
  );
}
