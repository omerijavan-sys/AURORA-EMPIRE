import { useCallback, useEffect, useRef, useState } from 'react';
import * as pom from '../utils/pomodoro';
import { chime, unlockAudio } from '../utils/sound';

/** Deep-focus timer. Time is derived from wall-clock end time, so it stays right if the tab sleeps. */
export function usePomodoro(initialFocusMinutes: number, onFocusDone: (minutes: number) => void) {
  const [s, setS] = useState<pom.PomState>(() => pom.initialPom(initialFocusMinutes));
  const [now, setNow] = useState(() => Date.now());
  const [alert, setAlert] = useState<pom.PomMode | null>(null);
  const doneRef = useRef(onFocusDone);
  doneRef.current = onFocusDone;
  const sRef = useRef(s);
  sRef.current = s;

  useEffect(() => {
    if (!s.running) return;
    const advance = () => {
      const t = Date.now();
      setNow(t);
      const r = pom.tick(sRef.current, t);
      if (r.finished) {
        setS(r.state);
        setAlert(r.finished);
        chime(r.finished === 'focus' ? 3 : 2);
        if (r.finished === 'focus') doneRef.current(Math.round(sRef.current.focusMs / 60_000));
      }
    };
    const id = window.setInterval(advance, 250);
    document.addEventListener('visibilitychange', advance);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', advance);
    };
  }, [s.running]);

  const start = useCallback(() => {
    unlockAudio();
    setAlert(null);
    setS((x) => pom.start(x, Date.now()));
  }, []);
  const pause = useCallback(() => setS((x) => pom.pause(x, Date.now())), []);
  const reset = useCallback(() => {
    setAlert(null);
    setS((x) => pom.reset(x));
  }, []);
  const mode = useCallback((m: pom.PomMode) => {
    setAlert(null);
    setS((x) => pom.setMode(x, m));
  }, []);
  const minutes = useCallback((m: number) => {
    setAlert(null);
    setS((x) => pom.setFocusMinutes(x, m));
  }, []);

  return { state: s, remaining: pom.remainingMs(s, s.running ? now : 0), total: pom.totalMs(s), alert, dismiss: () => setAlert(null), start, pause, reset, mode, minutes };
}
