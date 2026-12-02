/** Fair luck from the phone where it has it. */
export function random(): number {
  const crypto = globalThis.crypto;
  if (crypto?.getRandomValues) return crypto.getRandomValues(new Uint32Array(1))[0] / 4294967296;
  return Math.random();
}

export function randomId(length = 10): string {
  const letters = "abcdefghjkmnpqrstuvwxyz23456789";
  return Array.from({ length }, () => letters[Math.floor(random() * letters.length)]).join("");
}
