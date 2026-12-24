import { useCallback, useEffect, useRef, useState } from 'react'
import { getFeed, type FeedSource, type ShortVideo } from '../../lib/shorts/api'

/** What the feed shows: one or more lists from YouTube taken in turns, or a fixed list (My List). */
export interface Mode { key: string; sources: FeedSource[]; first?: ShortVideo[] }
type Status = 'loading' | 'idle' | 'failed' | 'end'

export function useFeed(mode: Mode, onNotice: (text: string) => void) {
  const [videos, setVideos] = useState<ShortVideo[]>([])
  const [status, setStatus] = useState<Status>('loading')
  const run = useRef({ id: 0, busy: false, turn: 0, tokens: [] as (string | null)[] })
  const notice = useRef(onNotice)
  useEffect(() => { notice.current = onNotice })

  const more = useCallback(async () => {
    const r = run.current
    if (r.busy) return
    const mine = r.id
    r.busy = true
    setStatus('loading')
    let next: Status = 'end'
    try {
      // Goes on until something new turns up: a page can hold only dramas already in the feed.
      for (let tries = 0; tries < 4; tries++) {
        const left = mode.sources.map((_, i) => (r.turn + i) % mode.sources.length).filter((i) => r.tokens[i] !== null)
        if (!left.length) break
        const at = left[0]
        r.turn = at + 1
        const page = await getFeed(mode.sources[at], r.tokens[at] ?? '')
        if (run.current.id !== mine) return
        r.tokens[at] = page.nextPageToken
        if (page.notice) notice.current(page.notice)
        let fresh = 0
        setVideos((v) => {
          const have = new Set(v.map((x) => x.videoId))
          const add = page.videos.filter((x) => !have.has(x.videoId) && have.add(x.videoId))
          return add.length ? [...v, ...add] : v
        })
        fresh = page.videos.length
        if (fresh) { next = r.tokens.some((t) => t !== null) ? 'idle' : 'end'; break }
      }
    } catch { next = 'failed' }
    if (run.current.id !== mine) return
    r.busy = false
    setStatus(next)
  }, [mode])

  useEffect(() => {
    const r = run.current
    Object.assign(r, { id: r.id + 1, busy: false, turn: 0, tokens: mode.sources.map(() => '') })
    setVideos(mode.first ?? [])
    void more()
    return () => { r.id++ }
  }, [mode, more])

  /** Starts the list again. `onward` goes on where it was, so there are new dramas to see, until there are none left. */
  const again = useCallback((onward: boolean) => {
    const r = run.current
    Object.assign(r, { id: r.id + 1, busy: false })
    if (!onward || !r.tokens.some(Boolean)) Object.assign(r, { turn: 0, tokens: mode.sources.map(() => '') })
    setVideos([])
    void more()
  }, [mode, more])

  return { videos, setVideos, status, more, again }
}
