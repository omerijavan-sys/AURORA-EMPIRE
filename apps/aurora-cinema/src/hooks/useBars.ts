import { useCallback, useEffect, useRef, useState } from 'react'

/** Player bars that fold away after a few seconds without a touch. `again` restarts the wait whenever it changes. */
export function useBars(again: unknown) {
  const [bars, setBars] = useState(true)
  const hide = useRef(0)
  const poke = useCallback(() => {
    setBars(true)
    clearTimeout(hide.current)
    const fold = () => {
      // An open list or panel would close with the bars.
      const at = document.activeElement
      if (at?.tagName === 'SELECT' || at?.getAttribute('aria-expanded') === 'true') hide.current = window.setTimeout(fold, 1000)
      else setBars(false)
    }
    hide.current = window.setTimeout(fold, 3500)
  }, [])
  useEffect(() => { poke(); return () => clearTimeout(hide.current) }, [poke, again])
  return { bars, poke }
}
