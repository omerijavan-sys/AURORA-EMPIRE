import { sb } from "./supabase";

/**
 * Prime Pay (Aurora Empire's KES wallet) is at /primepay on this same site and shares HypeCraft's logins.
 * The session goes over in the #fragment, which never reaches a server; the buyer confirms with their Prime Pay PIN
 * there, and Prime Pay marks the checkout paid (money held in escrow as usual).
 */
export async function payWithPrimePay(ref: string) {
  const back = `${location.origin}/hypecraft/?paid=${encodeURIComponent(ref)}`;
  const dest = `/checkout?app=market&ref=${encodeURIComponent(ref)}&back=${encodeURIComponent(back)}`;
  const { data } = await sb.auth.getSession();
  const s = data.session;
  location.href = s
    ? `/primepay/auth/handoff?to=${encodeURIComponent(dest)}#access_token=${encodeURIComponent(s.access_token)}&refresh_token=${encodeURIComponent(s.refresh_token)}`
    : `/primepay/login?next=${encodeURIComponent(dest)}`;
}
