// Auri Premium: who has it, and their own daily allowance. Premium is bought in Prime Pay (product auri_premium);
// the database's prime_has_entitlement() answers for the signed-in person. Anyone without it uses the free pool.
const URL_ = Deno.env.get('SUPABASE_URL') ?? ''
const ANON = Deno.env.get('SUPABASE_ANON_KEY') ?? ''
const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''

/** The signed-in person's account id when they have Auri Premium, otherwise null. Never throws. */
export async function premiumUser(req: Request): Promise<string | null> {
  const h = req.headers.get('Authorization') ?? ''
  const token = h.startsWith('Bearer ') ? h.slice(7) : ''
  if (!token || token === ANON || token.split('.').length !== 3) return null
  try {
    const headers = { apikey: ANON, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }
    const user = await fetch(`${URL_}/auth/v1/user`, { headers, signal: AbortSignal.timeout(5000) }).then((r) => (r.ok ? r.json() : null))
    if (!user?.id) return null
    const has = await fetch(`${URL_}/rest/v1/rpc/prime_has_entitlement`, { method: 'POST', headers, body: JSON.stringify({ p_product: 'auri_premium' }), signal: AbortSignal.timeout(5000) })
      .then((r) => (r.ok ? r.json() : false))
    return has === true ? user.id as string : null
  } catch { return null }
}

/** Takes n from this member's own allowance for today; false when it would go over cap. */
export async function claimPremium(user: string, kind: 'voice_seconds' | 'dub_parts', n: number, cap: number): Promise<boolean> {
  const res = await fetch(`${URL_}/rest/v1/rpc/auri_premium_claim`, {
    method: 'POST', headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ u: user, k: kind, n, cap }),
  })
  return res.ok && (await res.json()) === true
}
