// Write a message now, send it later. Also lists what is waiting in this chat.
import { useEffect, useState } from "react";
import { Trash } from "lucide-react";
import { backend } from "../lib/backend";
import { useApp } from "../lib/ctx";
import { Button, Sheet } from "./ui";
import { t } from "../lib/i18n";

const local = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);

export function ScheduleSheet({ conv, open, onClose }: { conv: string; open: boolean; onClose(): void }) {
  const { toast } = useApp();
  const [text, setText] = useState("");
  const [at, setAt] = useState("");
  const [waiting, setWaiting] = useState<{ id: string; text: string; send_at: string }[]>([]);
  const load = () => void backend.scheduled(conv).then(setWaiting);
  useEffect(() => {
    if (!open) return;
    setAt(local(new Date(Date.now() + 3600_000)));
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, conv]);
  const save = async () => {
    const when = new Date(at);
    if (!(when.getTime() > Date.now())) return toast(t("Pick a time in the future"));
    try {
      await backend.scheduleText(conv, text.trim(), when);
      setText("");
      load();
      toast(t("Message scheduled"));
    } catch (e) {
      toast((e as Error).message);
    }
  };
  return (
    <Sheet open={open} onClose={onClose} title={t("Schedule a message")}>
      <div className="space-y-3">
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} maxLength={4000} placeholder={t("Message")} aria-label={t("Message")} className="glass-soft w-full rounded-2xl bg-transparent p-3" />
        <input type="datetime-local" value={at} onChange={(e) => setAt(e.target.value)} aria-label={t("Send at")} className="glass-soft h-12 w-full rounded-2xl bg-transparent px-4" />
        <Button className="w-full" disabled={!text.trim()} onClick={() => void save()}>{t("Schedule")}</Button>
        {waiting.map((w) => (
          <div key={w.id} className="glass-soft flex items-center gap-3 rounded-2xl px-4 py-2.5">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm">{w.text}</p>
              <p className="text-xs text-white/45">{new Date(w.send_at).toLocaleString()}</p>
            </div>
            <button aria-label={t("Cancel")} onClick={() => void backend.cancelScheduled(w.id).then(load).catch((e: Error) => toast(e.message))} className="text-red-300"><Trash size={17} /></button>
          </div>
        ))}
      </div>
    </Sheet>
  );
}
