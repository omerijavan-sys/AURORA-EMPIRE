import type { Session } from '@supabase/supabase-js'
import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '../supabase'

/* What a signed-in person liked, saved, watched and follows in Micro Drama. Kept in Supabase, each person seeing only their own rows. */
export interface Watched { id: string; position: number; finished: boolean }
interface Mine { likes: string[]; saves: string[]; follows: string[]; watched: Watched[] }
const NOTHING: Mine = { likes: [], saves: [], follows: [], watched: [] }
type List = 'likes' | 'saves' | 'follows'

export function useMine(session: Session | null, onProblem: (text: string) => void) {
  const [mine, setMine] = useState(NOTHING)
  const [ready, setReady] = useState(false)
  const user = session?.user.id
  const problem = useRef(onProblem)
  useEffect(() => { problem.current = onProblem })

  useEffect(() => {
    setMine(NOTHING)
    setReady(false)
    if (!supabase || !user) return
    let alive = true
    void Promise.all([
      supabase.from('auri_shorts_marks').select('video_id,kind').order('created_at', { ascending: false }).limit(1000),
      supabase.from('auri_shorts_follows').select('category').order('created_at'),
      supabase.from('auri_shorts_history').select('video_id,position_seconds,finished').order('updated_at', { ascending: false }).limit(50),
    ]).then(([m, f, h]) => {
      if (!alive) return
      if (m.error || f.error || h.error) return problem.current('Your saved dramas couldn’t be loaded.')
      const ids = (kind: string) => m.data.filter((r) => r.kind === kind).map((r) => r.video_id as string)
      setMine({ likes: ids('like'), saves: ids('save'), follows: f.data.map((r) => r.category as string), watched: h.data.map((r) => ({ id: r.video_id, position: r.position_seconds, finished: r.finished })) })
      setReady(true)
    })
    return () => { alive = false }
  }, [user])

  /** Shows the change at once and takes it back if it couldn't be saved. */
  const toggle = useCallback(async (list: List, id: string) => {
    if (!supabase || !user) return
    const had = mine[list].includes(id)
    const put = (on: boolean) => setMine((m) => ({ ...m, [list]: on ? [id, ...m[list].filter((x) => x !== id)] : m[list].filter((x) => x !== id) }))
    put(!had)
    const kind = list === 'likes' ? 'like' : 'save'
    const follows = supabase.from('auri_shorts_follows')
    const marks = supabase.from('auri_shorts_marks')
    const { error } = list === 'follows'
      ? had ? await follows.delete().match({ user_id: user, category: id }) : await follows.upsert({ user_id: user, category: id })
      : had ? await marks.delete().match({ user_id: user, kind, video_id: id }) : await marks.upsert({ user_id: user, kind, video_id: id })
    if (error) { put(had); problem.current('That couldn’t be saved. Try again.') }
  }, [mine, user])

  const watch = useCallback((id: string, position: number, finished: boolean) => {
    if (!supabase || !user) return
    setMine((m) => ({ ...m, watched: [{ id, position, finished }, ...m.watched.filter((w) => w.id !== id)] }))
    void supabase.from('auri_shorts_history').upsert({ user_id: user, video_id: id, position_seconds: Math.floor(position), finished, updated_at: new Date().toISOString() }).then(() => {})
  }, [user])

  return { ...mine, ready, toggle, watch }
}
