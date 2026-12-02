import { DAILY_DARES } from "./content/daily";

const DAY = 24 * 60 * 60 * 1000;
/** 7pm in Nairobi is 4pm UTC all year round: Kenya does not change its clocks. */
const DROP_UTC = 16 * 60 * 60 * 1000;

export interface Drop {
  /** Counts the drops, one a day. */
  day: number;
  text: string;
  startsAt: number;
  endsAt: number;
}

export function dropAt(now: number): Drop {
  const day = Math.floor((now - DROP_UTC) / DAY);
  const startsAt = day * DAY + DROP_UTC;
  return { day, text: DAILY_DARES[((day % DAILY_DARES.length) + DAILY_DARES.length) % DAILY_DARES.length], startsAt, endsAt: startsAt + DAY };
}

export function countdown(ms: number): { hours: string; minutes: string; seconds: string } {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const two = (n: number) => String(n).padStart(2, "0");
  return { hours: two(Math.floor(total / 3600)), minutes: two(Math.floor((total % 3600) / 60)), seconds: two(total % 60) };
}

export interface Streak {
  /** The last drop that was done, or null before the first. */
  last: number | null;
  run: number;
  best: number;
  total: number;
}

export const noStreak: Streak = { last: null, run: 0, best: 0, total: 0 };

export function didDrop(streak: Streak, day: number): Streak {
  if (streak.last === day) return streak;
  const run = streak.last === day - 1 ? streak.run + 1 : 1;
  return { last: day, run, best: Math.max(streak.best, run), total: streak.total + 1 };
}

/** The run still alive today: it survives until a whole drop is missed. */
export const liveRun = (streak: Streak, day: number) => (streak.last !== null && streak.last >= day - 1 ? streak.run : 0);

const stamp = (ms: number) => new Date(ms).toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");

/** A calendar file that rings at 7pm Nairobi time every day, so people remember without any server. */
export function reminderFile(url: string, now: number): string {
  const next = dropAt(now).endsAt;
  return [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Aurora//Aurora Dare//EN",
    "BEGIN:VEVENT", "UID:daily-drop@aurora-dare", `DTSTAMP:${stamp(now)}`, `DTSTART:${stamp(next)}`, "DURATION:PT10M",
    "RRULE:FREQ=DAILY", "SUMMARY:Aurora Dare: today's dare just dropped", `DESCRIPTION:24 hours only. ${url}`,
    "BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:Today's dare just dropped", "TRIGGER:PT0M", "END:VALARM",
    "END:VEVENT", "END:VCALENDAR", "",
  ].join("\r\n");
}
