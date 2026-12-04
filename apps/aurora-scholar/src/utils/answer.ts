/** Parses a typed numeric answer such as "20 m/s", "1.2e23", "1.20×10^23", "-7" or "1/4". */
export function parseAnswer(input: string): number | null {
  const s = input
    .trim()
    .replace(/[−–]/g, '-')
    .replace(/\s*(?:×|x|\*)\s*10\s*\^\s*\{?\s*(-?\d+)\s*\}?/i, 'e$1')
    .replace(/,/g, '');
  const frac = /^(-?\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)/.exec(s);
  if (frac) return Number(frac[1]) / Number(frac[2]);
  const m = /^-?\d*\.?\d+(?:e-?\d+)?/i.exec(s);
  return m ? Number(m[0]) : null;
}

export function checkAnswer(input: string, value: number, tolerance = 0.01): boolean | null {
  const got = parseAnswer(input);
  if (got === null || !Number.isFinite(got)) return null;
  return Math.abs(got - value) <= Math.max(Math.abs(value) * tolerance, 0.005);
}
