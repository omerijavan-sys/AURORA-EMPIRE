import { motion } from 'framer-motion'
import { CheckCircle2, Cloud, Loader2, LogOut, Mail, X } from 'lucide-react'
import { useState } from 'react'
import { useLibrary } from '../lib/library'
import { backendReady } from '../lib/supabase'

export function AuthSheet({ onClose }: { onClose: () => void }) {
  const { session, signIn, signOut, watchlist, collections } = useLibrary()
  const [email, setEmail] = useState('')
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle')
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
            <button type="button" onClick={() => { void signOut(); onClose() }} className="glass mt-6 flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-semibold"><LogOut className="h-4 w-4" />Sign out</button>
          </>
        ) : (
          <>
            <h2 className="text-xl font-semibold">Sync your cinema</h2>
            <p className="mt-1 text-sm text-white/65">Your watchlist, collections and progress are saved on this device. Sign in to sync them everywhere.</p>
            {!backendReady ? (
              <p className="glass-thin mt-5 rounded-[18px] p-4 text-sm text-white/75">Cloud sync turns on once this deployment is connected to its Supabase project. Everything you save keeps working offline in the meantime.</p>
            ) : state === 'sent' ? (
              <div className="glass-thin mt-5 flex gap-3 rounded-[18px] p-4 text-sm"><CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-400" />Check {email} for a magic sign-in link.</div>
            ) : (
              <form className="mt-5 space-y-3" onSubmit={async (e) => {
                e.preventDefault()
                setState('sending')
                try { await signIn(email); setState('sent') } catch (x) { setErr((x as Error).message); setState('error') }
              }}>
                <label className="glass flex items-center gap-3 rounded-full px-4 py-3">
                  <Mail className="h-4 w-4 text-white/60" />
                  <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" aria-label="Email" className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-white/40" />
                </label>
                <button type="submit" disabled={state === 'sending'} className="cta-led flex w-full items-center justify-center gap-2 rounded-full py-3 text-sm font-semibold">
                  {state === 'sending' && <Loader2 className="h-4 w-4 animate-spin" />}Email me a magic link
                </button>
                {state === 'error' && <p className="text-xs text-crimson">{err}</p>}
              </form>
            )}
          </>
        )}
      </motion.div>
    </motion.div>
  )
}
