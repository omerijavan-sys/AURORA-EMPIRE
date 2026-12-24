/** Apart from the 3D code, so the interface can show the choices before that has arrived. */
export const CAPTION_STYLES = {
  yellow: { label: 'Bold yellow', fill: '#ffe81a', rest: '#ffffff', stroke: '#101000', box: '' },
  white: { label: 'Dark box', fill: '#ffe81a', rest: '#ffffff', stroke: '', box: 'rgba(18,20,32,0.82)' },
  green: { label: 'Neon green', fill: '#3dff6e', rest: '#ffffff', stroke: '#06210d', box: '' },
  boxed: { label: 'Yellow box', fill: '#e3192f', rest: '#111111', stroke: '', box: '#ffe100' },
} as const;
export type CaptionStyle = keyof typeof CAPTION_STYLES;

export const WATERMARK = 'BlockTown Stories · auroraprime.co.ke';
