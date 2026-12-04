export interface Theme {
  id: string;
  name: string;
  short: string;
  a1: string; // main arc / glow
  a2: string; // secondary
  cy: string; // cool accent
}
export const THEMES: Theme[] = [
  { id: 'crimson', name: 'GT500KR Track Crimson', short: 'CRIMSON', a1: '#ff1f3d', a2: '#ff7a8a', cy: '#22e3ff' },
  { id: 'blue', name: 'M-Sport Telemetry Blue', short: 'M-BLUE', a1: '#2f9bff', a2: '#9ad7ff', cy: '#22e3ff' },
  { id: 'amber', name: 'K.I.T.T. Orb Amber', short: 'AMBER', a1: '#ffb000', a2: '#ff5a00', cy: '#ffe08a' },
];
export const themeById = (id: string): Theme => THEMES.find((t) => t.id === id) ?? THEMES[0];
