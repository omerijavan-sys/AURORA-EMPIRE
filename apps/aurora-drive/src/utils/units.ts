export type Unit = 'kmh' | 'mph';
export const KMH_TO_MPH = 0.621371;
export const toUnit = (kmh: number, unit: Unit): number => (unit === 'kmh' ? kmh : kmh * KMH_TO_MPH);
export const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
export const compass = (deg: number): string => COMPASS[Math.round((((deg % 360) + 360) % 360) / 45) % 8];
