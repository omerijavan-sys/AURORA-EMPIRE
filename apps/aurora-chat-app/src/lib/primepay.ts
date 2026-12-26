import { backend } from "./backend";

/**
 * Prime Pay (Aurora Empire's KES wallet) is at /primepay on this same site and shares Nuron's logins.
 * Nuron keeps its session under its own storage key, so the session goes over in the #fragment,
 * which never reaches a server (the same hand-off Primegram X and PIXEL use). Money moves only
 * inside Prime Pay, after its PIN.
 */
const PRIME_PAY = "/primepay";

export async function openPrimePay(path = "/") {
  const dest = path.startsWith("/") ? path : `/${path}`;
  const { data } = await backend.sb.auth.getSession();
  const s = data.session;
  window.location.href = s
    ? `${PRIME_PAY}/auth/handoff?to=${encodeURIComponent(dest)}#access_token=${encodeURIComponent(s.access_token)}&refresh_token=${encodeURIComponent(s.refresh_token)}`
    : `${PRIME_PAY}/login?next=${encodeURIComponent(dest)}`;
}

/** Tip someone in KES, by account id: Nuron usernames can differ from Primegram's. */
export const tipWithPrimePay = (userId: string) =>
  openPrimePay(`/tip/${encodeURIComponent(userId)}?app=nuron&back=${encodeURIComponent(window.location.href)}`);
