// Coaching availability: turns a weekly schedule into concrete bookable slots (UTC ms).

import type { CoachingConfig } from "./types.ts";

export const DEFAULT_COACHING: CoachingConfig = {
  durationMin: 30,
  days: [1, 2, 3, 4, 5],
  startHour: 9,
  endHour: 17,
  tzOffsetMin: 180,
  leadHours: 12,
  horizonDays: 14,
};

export interface DaySlots {
  key: string; // YYYY-MM-DD in the creator's time zone
  label: string; // "Mon 14"
  slots: number[];
}

/** Every slot start between now + lead time and the horizon, grouped by the creator's local day. */
export function generateSlots(cfg: CoachingConfig, now: number, taken: Iterable<number> = []): DaySlots[] {
  const takenSet = new Set(taken);
  const off = cfg.tzOffsetMin * 60_000;
  const step = cfg.durationMin * 60_000;
  const earliest = now + cfg.leadHours * 3_600_000;
  const localNow = new Date(now + off);
  const dayStartLocal = Date.UTC(localNow.getUTCFullYear(), localNow.getUTCMonth(), localNow.getUTCDate());
  const out: DaySlots[] = [];
  const names = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  for (let d = 0; d <= cfg.horizonDays; d++) {
    const localMidnight = dayStartLocal + d * 86_400_000;
    const dow = new Date(localMidnight).getUTCDay();
    if (!cfg.days.includes(dow)) continue;
    const slots: number[] = [];
    for (let t = localMidnight + cfg.startHour * 3_600_000; t + step <= localMidnight + cfg.endHour * 3_600_000; t += step) {
      const utc = t - off;
      if (utc >= earliest && !takenSet.has(utc)) slots.push(utc);
    }
    if (slots.length) {
      const date = new Date(localMidnight);
      out.push({ key: date.toISOString().slice(0, 10), label: `${names[dow]} ${date.getUTCDate()}`, slots });
    }
  }
  return out;
}

/** True when `slot` is one of the schedule's slot starts and is still bookable. */
export function isValidSlot(cfg: CoachingConfig, slot: number, now: number): boolean {
  if (!Number.isSafeInteger(slot)) return false;
  return generateSlots(cfg, now).some((d) => d.slots.includes(slot));
}

/** "Mon 14 Dec, 10:30" in the creator's time zone. */
export function formatSlot(slot: number, tzOffsetMin: number): string {
  const d = new Date(slot + tzOffsetMin * 60_000);
  const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const hh = String(d.getUTCHours()).padStart(2, "0");
  const mm = String(d.getUTCMinutes()).padStart(2, "0");
  return `${days[d.getUTCDay()]} ${d.getUTCDate()} ${months[d.getUTCMonth()]}, ${hh}:${mm}`;
}

export function formatTz(tzOffsetMin: number): string {
  const sign = tzOffsetMin >= 0 ? "+" : "-";
  const a = Math.abs(tzOffsetMin);
  return `UTC${sign}${Math.floor(a / 60)}${a % 60 ? ":" + String(a % 60).padStart(2, "0") : ""}`;
}
