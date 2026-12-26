import { motion } from 'framer-motion'
import { CheckCircle2, Cloud, Crown, Loader2, KeyRound, LogOut, Mail, Wallet, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useLibrary } from '../lib/library'
import { backendReady, supabase } from '../lib/supabase'
import { openPrimePay } from '../lib/primepay'

type Premium = { active: boolean; until: string | null; price_cents: number | null }
const PERKS = ['Your own 3 hours a day of live AI voice translation', 'Voice dubbing of classic films even when the free daily voice is used up']

/** Auri Premium, bought in Prime Pay. The perks are enforced on Auri's server, not here. */
function PremiumCard() {
  const [p, setP] = useState<Premium | null>(null)
  useEffect(() => {
    void supabase?.rpc('auri_my_premium').then(({ data }) => { if (data) setP(data as Premium) })
  }, [])
  if (!p) return null
  const price = p.price_cents ? `KES ${Math.round(p.price_cents / 100)}` : ''
  return (
    <div className="glass-thin mt-5 rounded-[18px] p-4 text-sm">
      <p className="flex items-center gap-2 font-semibold"><Crown className="h-4 w-4 text-gold" />{p.active ? 'Auri Premium is on' : 'Auri Premium'}</p>
      {p.active && p.until && <p className="mt-1 text-white/65">Until {new Date(p.until).toLocaleDateString()}</p>}
      <ul className="mt-2 list-disc space-y-1 pl-5 text-white/75">{PERKS.map((x) => <li key={x}>{x}</li>)}</ul>
      <button type="button" onClick={() => void openPrimePay('/premium')} className="mt-3 rounded-full bg-gradient-to-r from-crimson to-gold px-4 py-2 font-semibold">
        {p.active ? 'Add 30 more days' : `Get Auri Premium${price ? ` · ${price} for 30 days` : ''}`}
      </button>
    </div>
  )
}

export function AuthSheet({ onClose }: { onClose: () => void }) {
  const { session, signIn, signInGoogle, signInPassword, signOut, watchlist, collections } = useLibrary()
  const [password, setPassword] = useState('')
  const [create, setCreate] = useState(false)
  const inApp = location.hostname === 'appassets.androidplatform.net' // Google refuses sign-in inside app web views
  const [email, setEmail] = useState('')
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'confirm' | 'error'>('idle')
  const [err, setErr] = useState('')

  return (
    <motion.div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <button type="button" aria-label="Close" onClick={onClose} className="absolute inset-0 bg-black/55" />
      <motion.div role="dialog" aria-modal="true" aria-label="Account" initial={{ y: 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 40, opacity: 0 }} transition={{ type: 'spring', stiffness: 260, damping: 28 }}
        className="glass glass-strong relative z-10 w-full max-w-md rounded-t-[34px] p-6 sm:rounded-[34px]">
        <button type="button" onClick={onClose} aria-label="Close" className="absolute right-4 top-4 grid h-9 w-9 place-items-center rounded-full hover:bg-white/10"><X className="h-4 w-4" /></button>
        <div className="mb-4 grid h-12 w-12 place-items-center rounded-2xl bg-gradient-to-br from-crimson to-gold"><Cloud className="h-6 w-6" /></div>
        {session ? (
          <>
            <h2 className="text-xl font-semibold">You're synced</h2>
            <p className="mt-1 text-sm text-white/65">{session.user.email}</p>
            <p className="mt-4 text-sm text-white/75">{watchlist.length} titles in your watchlist and {collections.length} collections are backed up and follow you to every device.</p>
            <PremiumCard />
            <button type="button" onClick={() => void openPrimePay('/')} className="glass mt-6 flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-semibold"><Wallet className="h-4 w-4" />Prime Pay wallet</button>
            <button type="button" onClick={() => { void signOut(); onClose() }} className="glass mt-3 flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-semibold"><LogOut className="h-4 w-4" />Sign out</button>
          </>
        ) : (
          <>
            <h2 className="text-xl font-semibold">Sync your cinema</h2>
            <p className="mt-1 text-sm text-white/65">Your watchlist, collections and progress are saved on this device. Sign in to sync them everywhere.</p>
            {!backendReady ? (
              <p className="glass-thin mt-5 rounded-[18px] p-4 text-sm text-white/75">Cloud sync turns on once this deployment is connected to its Supabase project. Everything you save keeps working offline in the meantime.</p>
            ) : state === 'sent' || state === 'confirm' ? (
              <div className="glass-thin mt-5 flex gap-3 rounded-[18px] p-4 text-sm"><CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-400" />{state === 'sent' ? `Check ${email} for a magic sign-in link.` : `Check ${email} to confirm your account, then sign in.`}</div>
            ) : (
              <div className="mt-5 space-y-3">
                {!inApp && (
                  <button type="button" onClick={() => { setState('sending'); signInGoogle().catch((x) => { setErr((x as Error).message); setState('error') }) }} className="flex w-full items-center justify-center gap-2 rounded-full bg-white py-3 text-sm font-semibold text-black">
                    <svg viewBox="0 0 48 48" width="18" height="18" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 13 4 4 13 4 24s9 20 20 20 20-9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>
                    Continue with Google
                  </button>
                )}
                {!inApp && <div className="text-center text-xs text-white/40">or use email</div>}
                <form className="space-y-3" onSubmit={async (e) => {
                  e.preventDefault()
                  setState('sending')
                  try {
                    if (password) setState((await signInPassword(email, password, create)) === 'in' ? 'idle' : 'confirm')
                    else { await signIn(email); setState('sent') }
                  } catch (x) { setErr((x as Error).message); setState('error') }
                }}>
                  <label className="glass flex items-center gap-3 rounded-full px-4 py-3">
                    <Mail className="h-4 w-4 text-white/60" />
                    <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" aria-label="Email" className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-white/40" />
                  </label>
                  <label className="glass flex items-center gap-3 rounded-full px-4 py-3">
                    <KeyRound className="h-4 w-4 text-white/60" />
                    <input type="password" minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Password (leave empty for a magic link)" aria-label="Password" className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-white/40" />
                  </label>
                  <button type="submit" disabled={state === 'sending'} className="cta-led flex w-full items-center justify-center gap-2 rounded-full py-3 text-sm font-semibold">
                    {state === 'sending' && <Loader2 className="h-4 w-4 animate-spin" />}{!password ? 'Email me a magic link' : create ? 'Create account' : 'Sign in'}
                  </button>
                  {password && <button type="button" onClick={() => setCreate((v) => !v)} className="w-full text-center text-xs text-white/55 underline-offset-2 hover:underline">{create ? 'I already have an account' : 'New here? Create an account'}</button>}
                  {state === 'error' && <p className="text-xs text-crimson">{err}</p>}
                </form>
                <p className="text-center text-[11px] text-white/40">Uses your Primegram account, so the same sign-in works there.</p>
              </div>
            )}
          </>
        )}
      </motion.div>
    </motion.div>
  )
}
