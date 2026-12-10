// Opening an invite link (/chat/?join=CODE): shows the group and lets you join it.
import { useEffect, useState } from "react";
import { backend, type InvitePreview } from "../lib/backend";
import { useApp } from "../lib/ctx";
import { Avatar, Button, Sheet, Spinner } from "./ui";
import { t } from "../lib/i18n";

const KEY = "aurora-join-code";

/** Reads ?join= from the address once, and keeps it through sign-in. */
export function takeJoinCode(): string | null {
  const url = new URL(location.href);
  const code = url.searchParams.get("join");
  if (code) {
    sessionStorage.setItem(KEY, code);
    url.searchParams.delete("join");
    history.replaceState(null, "", url.pathname + url.search + url.hash);
  }
  return sessionStorage.getItem(KEY);
}

export function JoinSheet({ code, onClose }: { code: string | null; onClose(): void }) {
  const { openChat, refresh, toast } = useApp();
  const [info, setInfo] = useState<InvitePreview | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!code) return;
    sessionStorage.removeItem(KEY);
    setInfo(undefined);
    backend.invitePreview(code).then(setInfo).catch(() => setInfo(null));
  }, [code]);

  const join = async () => {
    if (!code) return;
    setBusy(true);
    try {
      const id = await backend.joinByInvite(code);
      refresh();
      openChat(id);
      onClose();
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet open={!!code} onClose={onClose}>
      {info === undefined ? (
        <div className="grid place-items-center py-10">
          <Spinner size={24} />
        </div>
      ) : info === null ? (
        <div className="py-6 text-center">
          <p className="text-lg font-semibold">{t("This invite link isn't valid")}</p>
          <p className="mt-1 text-sm text-white/55">{t("It may have been reset by a group admin.")}</p>
          <Button variant="ghost" onClick={onClose} className="mt-5 w-full">
            {t("Close")}
          </Button>
        </div>
      ) : (
        <div className="flex flex-col items-center text-center">
          <Avatar name={info.title ?? t("Group")} color={info.accent_color} size={88} group src={info.avatar_url} />
          <p className="mt-3 text-xl font-semibold">{info.title ?? "Group"}</p>
          <p className="mt-1 text-sm text-white/55">{t("Group · {n} members", { n: info.members })}</p>
          {info.is_member ? (
            <Button
              onClick={() => {
                openChat(info.id);
                onClose();
              }}
              className="mt-5 w-full"
            >
              {t("Open chat")}
            </Button>
          ) : (
            <Button onClick={() => void join()} disabled={busy} className="mt-5 w-full">
              {busy ? t("Joining…") : t("Join group")}
            </Button>
          )}
        </div>
      )}
    </Sheet>
  );
}
