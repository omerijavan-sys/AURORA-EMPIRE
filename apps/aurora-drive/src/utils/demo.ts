/** Demo track: idle, a hard launch through 100 km/h, a slalom, hard braking, then a stop. Loops. */
export const DEMO_CYCLE = 38;
const LAUNCH_AT = 3;
const CRUISE_AT = 16;
const BRAKE_AT = 29;
const STOP_AT = 34;
const V_CRUISE = 125 * (1 - Math.exp(-(CRUISE_AT - LAUNCH_AT) / 5.2));

export function demoSpeed(tIn: number): number {
  const t = ((tIn % DEMO_CYCLE) + DEMO_CYCLE) % DEMO_CYCLE;
  if (t < LAUNCH_AT) return 0;
  if (t < CRUISE_AT) return 125 * (1 - Math.exp(-(t - LAUNCH_AT) / 5.2));
  if (t < BRAKE_AT) return V_CRUISE + 6 * Math.sin((2 * Math.PI * (t - CRUISE_AT)) / 6.5);
  if (t < STOP_AT) return V_CRUISE * (1 - (t - BRAKE_AT) / (STOP_AT - BRAKE_AT));
  return 0;
}

const smooth = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

export function demoAt(tIn: number): { kmh: number; gLong: number; gLat: number } {
  const t = ((tIn % DEMO_CYCLE) + DEMO_CYCLE) % DEMO_CYCLE;
  const kmh = demoSpeed(t);
  const dv = (demoSpeed(t + 0.05) - demoSpeed(t - 0.05)) / 0.1; // km/h per second
  const noise = Math.sin(t * 37.1) * 0.012 + Math.sin(t * 91.7) * 0.008;
  const gLong = dv / 3.6 / 9.80665 + noise;
  let gLat = Math.sin(t * 53.3) * 0.01;
  if (t >= CRUISE_AT && t < BRAKE_AT) {
    const env = smooth((t - CRUISE_AT) / 1.2) * smooth((BRAKE_AT - t) / 1.2);
    gLat += 0.82 * env * Math.sin((2 * Math.PI * (t - CRUISE_AT)) / 3.25);
  } else if (t >= LAUNCH_AT && t < CRUISE_AT) {
    gLat += 0.04 * Math.sin((t - LAUNCH_AT) * 1.7);
  }
  return { kmh, gLong, gLat };
}
