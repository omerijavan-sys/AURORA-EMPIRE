// Sheets for one message: edit your own text, or forward a copy to other chats.
import { useEffect, useMemo, useState } from "react";
import { Check, Search } from "lucide-react";
import { backend } from "../lib/backend";
import { chatFace, useApp } from "../lib/ctx";
import type { Message } from "../lib/types";
import { preview } from "../lib/preview";
import { Avatar, Button, Sheet } from "./ui";
import { t } from "../lib/i18n";

/** WhatsApp lets you edit for 15 minutes. */
export const EDIT_WINDOW_MS = 15 * 60 * 1000;
export const canEdit = (m: Message, myId: string) =>
  m.sender_id === myId && m.kind === "text" && !m.media_meta.poll && !m.media_meta.location && !m.media_meta.contact && !m.pending && !m.unreadable && !m.deleted_at && Date.now() - new Date(m.created_at).getTime() < EDIT_WINDOW_MS;

export function EditSheet({ m, onClose, onSaved }: { m: Message | null; onClose(): void; onSaved(m: Message): void }) {
  const { toast } = useApp();
  const [text, setText] = useState("");
  const [saving, setSaving] = useState(false);
  useEffect(() => setText(m?.body ?? ""), [m]);

  const save = async () => {
    const body = text.trim();
    if (!m || !body || body === m.body) return onClose();
    setSaving(true);
    try {
      await backend.editMessage(m, body);
      onSaved({ ...m, body, edited_at: new Date().toISOString() });
      onClose();
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet open={!!m} onClose={onClose} title={t("Edit message")}>
      <textarea
        autoFocus
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            void save();
          }
        }}
        rows={4}
        maxLength={4000}
        className="glass-soft w-full resize-none rounded-2xl p-4 text-[0.9375rem]"
      />
      <div className="mt-4 flex gap-2">
        <Button variant="ghost" onClick={onClose} className="flex-1">
          {t("Cancel")}
        </Button>
        <Button onClick={() => void save()} disabled={saving || !text.trim()} className="flex-1">
          {t("Save")}
        </Button>
      </div>
    </Sheet>
  );
}

export function ForwardSheet({ m, onClose }: { m: Message | null; onClose(): void }) {
  const { me, convs, toast, refresh } = useApp();
  const [picked, setPicked] = useState<string[]>([]);
  const [q, setQ] = useState("");
  const [sending, setSending] = useState(false);
  useEffect(() => {
    setPicked([]);
    setQ("");
  }, [m]);

  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return convs.filter((c) => !s || chatFace(c, me.id).name.toLowerCase().includes(s));
  }, [convs, me.id, q]);

  const send = async () => {
    if (!m) return;
    setSending(true);
    let failed = 0;
    for (const id of picked) {
      try {
        await backend.forward(m, id);
      } catch {
        failed++;
      }
    }
    setSending(false);
    refresh();
    toast(failed ? t("{sent} sent, {failed} failed", { sent: picked.length - failed, failed }) : picked.length === 1 ? t("Forwarded") : t("Forwarded to {n} chats", { n: picked.length }));
    onClose();
  };

  return (
    <Sheet open={!!m} onClose={onClose} title={t("Forward to…")}>
      {m && <p className="mb-3 line-clamp-2 rounded-2xl bg-white/[0.05] px-3 py-2 text-sm text-white/60">{preview(m)}</p>}
      <label className="glass-soft mb-3 flex h-11 items-center gap-2 rounded-2xl px-3">
        <Search size={17} className="text-white/45" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("Search chats")} className="flex-1 bg-transparent" />
      </label>
      <div className="max-h-[42dvh] overflow-y-auto no-scrollbar">
        {list.map((c) => {
          const face = chatFace(c, me.id);
          const on = picked.includes(c.id);
          return (
            <button
              key={c.id}
              onClick={() => setPicked((p) => (on ? p.filter((x) => x !== c.id) : p.length >= 5 ? p : [...p, c.id]))}
              className="flex w-full items-center gap-3 rounded-2xl px-2 py-2 text-left hover:bg-white/[0.05]"
            >
              <Avatar name={face.name} color={face.color} size={42} group={c.is_group} src={face.avatar} />
              <span className="flex-1 truncate">{face.name}</span>
              <span className={`grid h-6 w-6 place-items-center rounded-full border ${on ? "border-crimson bg-crimson" : "border-white/25"}`}>{on && <Check size={14} />}</span>
            </button>
          );
        })}
      </div>
      <p className="mt-2 text-center text-xs text-white/40">{t("You can forward to up to 5 chats at once.")}</p>
      <Button onClick={() => void send()} disabled={!picked.length || sending} className="mt-3 w-full">
        {sending ? t("Sending…") : picked.length ? t("Send to {n}", { n: picked.length }) : t("Pick chats")}
      </Button>
    </Sheet>
  );
}
