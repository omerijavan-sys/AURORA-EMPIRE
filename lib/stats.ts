/** The crush meter. It is a game score worked out only from real activity. */
export function crushLevel(admirers: number, notes: number, invites: number, views: number): number {
  const score = admirers * 12 + notes * 3 + invites * 6 + Math.min(views, 50) * 0.5;
  if (score <= 0) return 0;
  return Math.max(1, Math.min(99, Math.round(99 * (1 - Math.exp(-score / 90)))));
}

export function crushTitle(level: number): string {
  if (level === 0) return "Quiet season";
  if (level < 25) return "Mystery person";
  if (level < 50) return "Low-key crush";
  if (level < 75) return "Hot topic";
  if (level < 90) return "Main Character";
  return "The whole plot";
}

export const INVITES_PER_OPEN = 3;

export function timeAgo(at: number, now: number): string {
  const seconds = Math.max(0, Math.round((now - at) / 1000));
  if (seconds < 60) return "just now";
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min ago`;
  if (seconds < 86_400) return `${Math.floor(seconds / 3600)} h ago`;
  const days = Math.floor(seconds / 86_400);
  return days === 1 ? "yesterday" : `${days} days ago`;
}
