// Accounts Center shared by Nuron, Primegram X, XORA and PIXEL (one sign-in system, so one set of links).
// Linking: one account shows a short code; the person signs in to the other account (any of the apps) and types it.
// Sharing: a new text status can also go out as a post on the linked apps; the server copies it as each account's own
// post. The database functions live in Primegram X's repo (supabase/migrations/20261225100000_accounts_center.sql).
import { backend } from "./backend";

export type AppKey = "primegram" | "xora" | "pixel" | "nuron";
export const APP_LABEL: Record<AppKey, string> = { primegram: "Primegram X", xora: "XORA", pixel: "PIXEL", nuron: "Nuron" };
export const APPS: AppKey[] = ["nuron", "primegram", "xora", "pixel"];

export type AppProfile = { handle: string | null; name: string | null; avatar: string | null } | null;
export type CenterAccount = { user_id: string; is_me: boolean; linked_at: string | null; email_hint: string | null; apps: Record<AppKey, AppProfile> };
export type CenterRecent = { source_app: AppKey; target_app: AppKey; to_me: boolean; status: "posted" | "failed"; created_at: string };
export type Center = { me: string; accounts: CenterAccount[]; recent: CenterRecent[] };
export type ShareTarget = { user_id: string; app: AppKey; app_label: string; is_me: boolean; handle: string | null; name: string | null; avatar: string | null; blocked: string | null };
export type CrosspostResult = { user_id: string; app: AppKey; app_label: string; ok: boolean; id: string | null; error: string | null };
export type CodeAnswer = { ok: boolean; error?: string; account?: Pick<CenterAccount, "user_id" | "apps" | "email_hint">; already_linked?: boolean };

const call = async <T,>(fn: string, args?: Record<string, unknown>): Promise<T> => {
  const { data, error } = await backend.sb.rpc(fn, args);
  if (error) throw new Error(error.message);
  return data as T;
};

export const loadCenter = () => call<Center>("acct_center");
export const makeLinkCode = () => call<{ code: string; expires_at: string }>("acct_link_code_new", { _app: "nuron" });
export const peekLinkCode = (code: string) => call<CodeAnswer>("acct_link_code_peek", { _code: code }).catch((e: Error) => ({ ok: false, error: e.message }) as CodeAnswer);
export const redeemLinkCode = (code: string) => call<CodeAnswer>("acct_link_code_redeem", { _code: code }).catch((e: Error) => ({ ok: false, error: e.message }) as CodeAnswer);
export const unlinkAccount = (otherId: string) => call<void>("account_unlink", { _other: otherId });
export const loadShareTargets = () => call<ShareTarget[]>("acct_share_targets", { _from_app: "nuron" }).then((r) => r ?? [], () => [] as ShareTarget[]);

export const targetKey = (x: { user_id: string; app: string }) => `${x.app}:${x.user_id}`;
const PICK_KEY = "nuron-share-to";
export const rememberedPicks = (): string[] => { try { return JSON.parse(localStorage.getItem(PICK_KEY) || "[]"); } catch { return []; } };
export const rememberPicks = (keys: string[]) => { try { localStorage.setItem(PICK_KEY, JSON.stringify(keys)); } catch { /* private mode */ } };

/** Copies a posted text status to the picked apps. Never throws. */
export async function crosspost(statusId: string, picks: { user_id: string; app: AppKey }[]): Promise<CrosspostResult[]> {
  if (!picks.length) return [];
  try {
    return (await call<CrosspostResult[]>("acct_crosspost", { _source_app: "nuron", _source_id: statusId, _targets: picks.map(({ user_id, app }) => ({ user_id, app })) })) ?? [];
  } catch (e) {
    return picks.map((p) => ({ ...p, app_label: APP_LABEL[p.app], ok: false, id: null, error: (e as Error).message }));
  }
}
