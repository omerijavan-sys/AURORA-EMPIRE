import { supabase } from './supabase'

/**
 * Prime Pay (Aurora Empire's KES wallet) is at /primepay on this same site and shares Auri's accounts.
 * The session goes over in the #fragment, which never reaches a server. Inside the Android app the page
 * opens on the website, where the person signs in if needed.
 */
export async function openPrimePay(path = '/') {
  const dest = path.startsWith('/') ? path : `/${path}`
  const site = location.hostname === 'appassets.androidplatform.net' ? 'https://auroraprime.co.ke' : location.origin
  const s = supabase ? (await supabase.auth.getSession()).data.session : null
  location.href = s
    ? `${site}/primepay/auth/handoff?to=${encodeURIComponent(dest)}#access_token=${encodeURIComponent(s.access_token)}&refresh_token=${encodeURIComponent(s.refresh_token)}`
    : `${site}/primepay/login?next=${encodeURIComponent(dest)}`
}
