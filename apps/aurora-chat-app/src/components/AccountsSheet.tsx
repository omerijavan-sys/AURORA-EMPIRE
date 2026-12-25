// Accounts Center: link Nuron with Primegram X, XORA and PIXEL accounts, even ones on other emails.
import { useCallback, useEffect, useRef, useState } from "react";
import { Copy, ShieldCheck, Unlink } from "lucide-react";
import { Button, Sheet } from "./ui";
import { t, locale } from "../lib/i18n";
import { APP_LABEL, APPS, loadCenter, makeLinkCode, peekLinkCode, redeemLinkCode, unlinkAccount, type Center, type CenterAccount } from "../lib/accounts";

type Shown = Pick<CenterAccount, "apps" | "email_hint"> & { is_me?: boolean };

function AccountRow({ account, onUnlink }: { account: Shown; onUnlink?: () => void }) {
  const first = APPS.map((a) => account.apps[a]).find(Boolean);
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-3">
        {first?.avatar ? <img src={first.avatar} alt="" className="h-10 w-10 rounded-full object-cover" />
          : <div className="grid h-10 w-10 place-items-center rounded-full bg-white/10 font-bold">{(first?.name || "?").slice(0, 1).toUpperCase()}</div>}
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">{first?.name || t("Account")}{account.is_me ? ` ${t("(you)")}` : ""}</p>
          <p className="truncate text-xs text-white/50">{account.email_hint || t("No email")}</p>
        </div>
        {onUnlink && (
          <button onClick={onUnlink} className="flex items-center gap-1 rounded-full bg-red-500/15 px-3 py-1.5 text-sm text-red-300"><Unlink size={14} /> {t("Unlink")}</button>
        )}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {APPS.map((a) => {
          const p = account.apps[a];
          return (
            <span key={a} className={`rounded-full px-2 py-1 text-[11px] ${p ? "bg-white/15" : "bg-white/5 text-white/40"}`}>
              {APP_LABEL[a]}{p?.handle ? ` @${p.handle}` : p ? "" : `: ${t("not set up")}`}
            </span>
          );
        })}
      </div>
    </div>
  );
}

export function AccountsSheet({ open, onClose, toast }: { open: boolean; onClose: () => void; toast: (s: string) => void }) {
  const [center, setCenter] = useState<Center | null>(null);
  const [code, setCode] = useState<{ code: string; expires_at: string } | null>(null);
  const [left, setLeft] = useState(0);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<{ account: Shown; already: boolean } | null>(null);

  const say = useRef(toast);
  say.current = toast;
  const reload = useCallback(() => void loadCenter().then(setCenter, (e: Error) => say.current(e.message)), []);
  useEffect(() => { if (open) reload(); }, [open, reload]);
  useEffect(() => {
    if (!code) return;
    const tick = () => {
      const s = Math.max(0, Math.round((new Date(code.expires_at).getTime() - Date.now()) / 1000));
      setLeft(s);
      if (s === 0) setCode(null);
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [code]);

  const showCode = async () => {
    setBusy(true);
    try { setCode(await makeLinkCode()); } catch (e) { toast((e as Error).message); }
    setBusy(false);
  };
  const check = async () => {
    setBusy(true);
    const r = await peekLinkCode(typed);
    setBusy(false);
    if (!r.ok || !r.account) return toast(r.error || t("That code didn't work"));
    setPreview({ account: r.account, already: !!r.already_linked });
  };
  const link = async () => {
    setBusy(true);
    const r = await redeemLinkCode(typed);
    setBusy(false);
    if (!r.ok) return toast(r.error || t("That code didn't work"));
    toast(t("Accounts linked"));
    setPreview(null);
    setTyped("");
    reload();
  };
  const unlink = async (a: CenterAccount) => {
    if (!window.confirm(t("Unlink this account? Neither account will be able to post to the other's apps any more."))) return;
    try { await unlinkAccount(a.user_id); toast(t("Unlinked")); reload(); } catch (e) { toast((e as Error).message); }
  };

  const me = center?.accounts.find((a) => a.is_me);
  const linked = center?.accounts.filter((a) => !a.is_me) ?? [];

  return (
    <Sheet open={open} onClose={onClose} title={t("Accounts Center")}>
      <div className="space-y-4 text-sm">
        <p className="text-white/60">{t("Link your Nuron, Primegram X, XORA and PIXEL accounts, even ones on different Gmail addresses. A new text status can then also go out as a post on the linked apps you tick.")}</p>
        {me && <div className="glass-soft rounded-2xl p-3"><p className="mb-2 text-xs uppercase tracking-wider text-white/40">{t("This account")}</p><AccountRow account={me} /></div>}
        <div className="glass-soft space-y-3 rounded-2xl p-3">
          <p className="text-xs uppercase tracking-wider text-white/40">{t("Linked accounts ({n} of 5)", { n: linked.length })}</p>
          {linked.length === 0 && <p className="text-white/50">{t("No linked accounts yet.")}</p>}
          {linked.map((a) => <AccountRow key={a.user_id} account={a} onUnlink={() => void unlink(a)} />)}
        </div>
        <div className="glass-soft space-y-3 rounded-2xl p-3">
          <p className="font-semibold">{t("Link another account")}</p>
          <ol className="list-decimal space-y-1 pl-4 text-xs text-white/55">
            <li>{t("Show a code here.")}</li>
            <li>{t("Sign in to your other account in any of the four apps, open Accounts Center there and type the code.")}</li>
          </ol>
          {code ? (
            <div className="space-y-2 text-center">
              <p className="font-mono text-3xl tracking-[0.3em]">{code.code}</p>
              <p className="text-xs text-white/50">{t("Works once, for {time}. Never give it to anyone else.", { time: `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}` })}</p>
              <button className="mx-auto flex items-center gap-1 rounded-full bg-white/10 px-3 py-1.5" onClick={() => { void navigator.clipboard?.writeText(code.code); toast(t("Copied")); }}><Copy size={14} /> {t("Copy")}</button>
            </div>
          ) : (
            <Button className="w-full" disabled={busy || linked.length >= 5} onClick={() => void showCode()}>{linked.length >= 5 ? t("Unlink one first") : t("Show my code")}</Button>
          )}
          <div className="space-y-2 border-t border-white/10 pt-3">
            <p className="text-xs text-white/55">{t("Got a code from your other account?")}</p>
            <div className="flex gap-2">
              <input value={typed} onChange={(e) => { setTyped(e.target.value.toUpperCase()); setPreview(null); }} placeholder="····-····" maxLength={9}
                className="glass h-11 flex-1 rounded-2xl px-4 font-mono tracking-widest" aria-label={t("Link code")} />
              <Button variant="ghost" disabled={busy || typed.replace(/[^A-Za-z0-9]/g, "").length !== 8} onClick={() => void check()}>{t("Check")}</Button>
            </div>
          </div>
          {preview && (
            <div className="space-y-3">
              <AccountRow account={preview.account} />
              {preview.already ? <p className="text-white/55">{t("You're already linked with this account.")}</p> : (
                <>
                  <div className="flex gap-2 rounded-2xl bg-amber-500/10 p-3 text-xs text-amber-200">
                    <ShieldCheck size={16} className="shrink-0" />
                    <span>{t("Only link accounts that are both yours. Once linked, each account can post to the other's apps. Either one can unlink at any time.")}</span>
                  </div>
                  <Button className="w-full" disabled={busy} onClick={() => void link()}>{t("Link this account")}</Button>
                </>
              )}
            </div>
          )}
        </div>
        {!!center?.recent.length && (
          <div className="glass-soft space-y-1 rounded-2xl p-3">
            <p className="mb-1 text-xs uppercase tracking-wider text-white/40">{t("Recent sharing between accounts")}</p>
            {center.recent.map((r, i) => (
              <p key={i} className="text-xs text-white/55">
                {new Date(r.created_at).toLocaleString(locale(), { dateStyle: "medium", timeStyle: "short" })}:{" "}
                {r.to_me ? t("a linked account shared a post here from {from} to {to}", { from: APP_LABEL[r.source_app], to: APP_LABEL[r.target_app] })
                  : t("you shared a post from {from} to {to}", { from: APP_LABEL[r.source_app], to: APP_LABEL[r.target_app] })}
                {r.status === "failed" ? ` ${t("(didn't go)")}` : ""}
              </p>
            ))}
          </div>
        )}
      </div>
    </Sheet>
  );
}
