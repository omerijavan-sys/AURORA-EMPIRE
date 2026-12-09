/** Small saved copies on the phone, so screens open instantly and still show something offline. */
export function keep<T>(key: string, value: T) {
  try { localStorage.setItem(`elite_${key}`, JSON.stringify({ at: Date.now(), value })); } catch { /* full or blocked */ }
}
export function kept<T>(key: string): { at: number; value: T } | null {
  try { return JSON.parse(localStorage.getItem(`elite_${key}`) || "null"); } catch { return null; }
}
export function forgetAll() {
  try { Object.keys(localStorage).filter(k => /^elite_(feed|chats)/.test(k)).forEach(k => localStorage.removeItem(k)); } catch { /* ignore */ }
}
