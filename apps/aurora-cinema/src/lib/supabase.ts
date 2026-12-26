import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const anon = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

export const supabase: SupabaseClient | null = url && anon ? createClient(url, anon, { auth: { persistSession: true, detectSessionInUrl: true } }) : null
export const SUPABASE_URL = url ?? null
export const SUPABASE_ANON = anon ?? null
export const backendReady = Boolean(supabase)

export async function invokeFunction<T>(name: string, init: { query?: Record<string, string>; body?: unknown } = {}): Promise<T> {
  if (!url || !anon) throw new Error('backend-not-configured')
  const qs = init.query ? `?${new URLSearchParams(init.query).toString()}` : ''
  const res = await fetch(`${url}/functions/v1/${name}${qs}`, {
    method: init.body ? 'POST' : 'GET',
    headers: { apikey: anon, Authorization: `Bearer ${anon}`, ...(init.body ? { 'Content-Type': 'application/json' } : {}) },
    body: init.body ? JSON.stringify(init.body) : undefined,
  })
  if (!res.ok) throw new Error(`${name} ${res.status}`)
  return res.json() as Promise<T>
}

/** The signed-in person's token for the AI voice, so Auri Premium members get their own allowance. Empty when signed out. */
export async function signedInHeader(): Promise<Record<string, string>> {
  const s = supabase ? (await supabase.auth.getSession()).data.session : null
  return s ? { Authorization: `Bearer ${s.access_token}` } : {}
}

/** Public address of the website. The Android app runs from a private address, so shared links use this. */
export const PUBLIC_URL: string = (import.meta.env.VITE_PUBLIC_URL as string | undefined) || `${location.origin}${location.pathname}`
