import type { RealtimeChannel } from '@supabase/supabase-js'
import { PUBLIC_URL, supabase } from './supabase'

export type PartyMessage =
  | { kind: 'chat'; from: string; name: string; text: string; at: number }
  | { kind: 'react'; from: string; emoji: string; at: number }
  | { kind: 'state'; from: string; playing: boolean; time: number; at: number; video: string }
  | { kind: 'hello'; from: string; name: string; at: number }
  | { kind: 'beat'; from: string; name: string; at: number }

export const makeRoomCode = () => {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  const bytes = crypto.getRandomValues(new Uint8Array(6))
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('')
}

export const partyLink = (code: string, type: string, id: number) => {
  const u = new URL(PUBLIC_URL)
  u.search = ''
  u.hash = ''
  u.searchParams.set('party', code)
  u.searchParams.set('t', `${type}:${id}`)
  return u.toString()
}

const me = (() => {
  try {
    const k = 'ac:party:me'
    const v = localStorage.getItem(k)
    if (v) return v
    const n = crypto.randomUUID()
    localStorage.setItem(k, n)
    return n
  } catch {
    return crypto.randomUUID()
  }
})()
export const selfId = me

/** One watch-party room. Supabase Realtime when connected, otherwise BroadcastChannel (same-device tabs). */
export class PartyRoom {
  readonly code: string
  readonly mode: 'realtime' | 'local'
  private ch?: RealtimeChannel
  private bc?: BroadcastChannel
  private listeners = new Set<(m: PartyMessage) => void>()
  private peers = new Map<string, { name: string; seen: number }>()
  private beat?: number
  onPeers?: (peers: { id: string; name: string }[]) => void

  name: string

  constructor(code: string, name: string) {
    this.code = code
    this.name = name
    this.mode = supabase ? 'realtime' : 'local'
  }

  async connect() {
    if (supabase) {
      this.ch = supabase.channel(`party:${this.code}`, { config: { broadcast: { self: false }, presence: { key: me } } })
      this.ch.on('broadcast', { event: 'm' }, ({ payload }) => this.receive(payload as PartyMessage))
      this.ch.on('presence', { event: 'sync' }, () => {
        const st = this.ch!.presenceState<{ name: string }>()
        this.peers.clear()
        Object.entries(st).forEach(([id, metas]) => id !== me && this.peers.set(id, { name: metas[0]?.name ?? 'Guest', seen: Date.now() }))
        this.emitPeers()
      })
      await new Promise<void>((resolve) => {
        this.ch!.subscribe(async (status) => {
          if (status === 'SUBSCRIBED') {
            await this.ch!.track({ name: this.name })
            resolve()
          }
        })
        setTimeout(resolve, 4000)
      })
    } else {
      this.bc = new BroadcastChannel(`aurora-party-${this.code}`)
      this.bc.onmessage = (e) => this.receive(e.data as PartyMessage)
      this.beat = window.setInterval(() => {
        this.send({ kind: 'beat', from: me, name: this.name, at: Date.now() })
        const now = Date.now()
        let changed = false
        this.peers.forEach((p, id) => { if (now - p.seen > 12000) { this.peers.delete(id); changed = true } })
        if (changed) this.emitPeers()
      }, 4000)
    }
    this.send({ kind: 'hello', from: me, name: this.name, at: Date.now() })
  }

  private emitPeers() {
    this.onPeers?.([...this.peers.entries()].map(([id, p]) => ({ id, name: p.name })))
  }

  private receive(m: PartyMessage) {
    if (m.from === me) return
    if (this.mode === 'local' && (m.kind === 'beat' || m.kind === 'hello')) {
      const known = this.peers.has(m.from)
      this.peers.set(m.from, { name: m.name, seen: Date.now() })
      if (!known) this.emitPeers()
      if (m.kind === 'beat') return
    }
    this.listeners.forEach((l) => l(m))
  }

  send(m: PartyMessage) {
    if (this.ch) void this.ch.send({ type: 'broadcast', event: 'm', payload: m })
    this.bc?.postMessage(m)
  }

  on(fn: (m: PartyMessage) => void) {
    this.listeners.add(fn)
    return () => this.listeners.delete(fn)
  }

  leave() {
    if (this.beat) clearInterval(this.beat)
    this.bc?.close()
    if (this.ch && supabase) void supabase.removeChannel(this.ch)
    this.listeners.clear()
  }
}
