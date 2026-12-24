import type { Stat } from './types';

export const STAT_COLOR = '#36e54a';
const PREFIX_LABELS = /^(level|lv|lvl|iq|age|rank|day|floor|chapter)$/i;

/** How a floating number reads: "$1,200", "160 cm", "Level 3", "❤️ 5". */
export function formatStat(stat: Pick<Stat, 'label' | 'icon'>, value: number): string {
  const n = Math.round(value);
  const digits = Math.abs(n).toLocaleString('en-US');
  const sign = n < 0 ? '-' : '';
  if (/^\p{Sc}$/u.test(stat.icon) || /^(ksh|kes)$/i.test(stat.icon)) return `${sign}${stat.icon}${stat.icon.length > 1 ? ' ' : ''}${digits}`;
  // A symbol stands alone for hearts and the like; otherwise the unit ("cm") reads better.
  if (stat.icon && (!stat.label || /heart|star|life|lives/i.test(stat.label))) return `${stat.icon} ${sign}${digits}`;
  if (!stat.label) return sign + digits;
  return PREFIX_LABELS.test(stat.label) ? `${stat.label} ${sign}${digits}` : `${sign}${digits} ${stat.label}`;
}

export const formatDelta = (stat: Pick<Stat, 'label' | 'icon'>, delta: number) =>
  `${delta > 0 ? '+' : '-'}${formatStat(stat, Math.abs(delta))}`;
