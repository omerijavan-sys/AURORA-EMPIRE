// The same matching the server's search uses (every word of the query starts some word of the text), for
// encrypted messages, which only this device can read.
const words = (s: string) => s.toLowerCase().split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean);

export function matches(text: string, query: string): boolean {
  const q = words(query);
  const body = words(text);
  return q.length > 0 && q.every((w) => body.some((b) => b.startsWith(w)));
}
