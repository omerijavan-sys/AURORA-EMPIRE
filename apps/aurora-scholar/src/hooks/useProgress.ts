import { useCallback, useEffect, useState } from 'react';
import type { Rating } from '../types';
import { review, dayKey } from '../utils/srs';
import { EMPTY, clearAll, load, save } from '../utils/storage';
import type { Persisted } from '../utils/storage';

export function useProgress() {
  const [data, setData] = useState<Persisted>(load);
  useEffect(() => save(data), [data]);

  const rate = useCallback((id: string, rating: Rating) => {
    const now = Date.now();
    const day = dayKey(now);
    setData((d) => ({
      ...d,
      cards: { ...d.cards, [id]: review(d.cards[id], rating, now) },
      reviews: d.reviews + 1,
      days: d.days.includes(day) ? d.days : [...d.days.slice(-400), day],
    }));
  }, []);

  const recordFocus = useCallback((minutes: number) => {
    const day = dayKey(Date.now());
    setData((d) => {
      const p = d.pomodoro.date === day ? d.pomodoro : { date: day, sessions: 0, minutes: 0 };
      return { ...d, pomodoro: { date: day, sessions: p.sessions + 1, minutes: p.minutes + minutes } };
    });
  }, []);

  const setFocusMinutes = useCallback((m: number) => setData((d) => ({ ...d, focusMinutes: m })), []);
  const reset = useCallback(() => {
    clearAll();
    setData(EMPTY);
  }, []);

  const today = dayKey(Date.now());
  const todays = data.pomodoro.date === today ? data.pomodoro : { date: today, sessions: 0, minutes: 0 };
  return { data, rate, recordFocus, setFocusMinutes, reset, todays };
}
