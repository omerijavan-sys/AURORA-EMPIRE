import { useEffect, useState } from 'react';

type Sentinel = { release: () => Promise<void>; addEventListener: (t: 'release', cb: () => void) => void };
type WakeNav = Navigator & { wakeLock?: { request: (t: 'screen') => Promise<Sentinel> } };

/** Keeps the screen awake while `active` (dashboard-mount use). Re-acquires after tab switches. */
export function useWakeLock(active: boolean): 'off' | 'on' | 'unsupported' {
  const [status, setStatus] = useState<'off' | 'on' | 'unsupported'>('off');
  useEffect(() => {
    const nav = navigator as WakeNav;
    if (!active) {
      setStatus('off');
      return;
    }
    if (!nav.wakeLock) {
      setStatus('unsupported');
      return;
    }
    let sentinel: Sentinel | null = null;
    let cancelled = false;
    const acquire = async () => {
      try {
        const s = await nav.wakeLock!.request('screen');
        if (cancelled) {
          void s.release();
          return;
        }
        sentinel = s;
        setStatus('on');
        s.addEventListener('release', () => !cancelled && setStatus('off'));
      } catch {
        setStatus('off');
      }
    };
    void acquire();
    const onVisible = () => document.visibilityState === 'visible' && void acquire();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisible);
      void sentinel?.release();
    };
  }, [active]);
  return status;
}
