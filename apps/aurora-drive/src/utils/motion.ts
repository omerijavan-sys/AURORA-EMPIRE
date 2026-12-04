/**
 * Converts DeviceMotion axes (device frame, m/s², gravity included, W3C sign convention
 * where a phone lying face-up reads +9.8 on z) into vehicle axes.
 * Result: long > 0 accelerating, lat > 0 accelerating to the right (right-hand corner).
 *
 * "upright": phone on a dash mount, screen facing the driver. z points to the rear.
 * "flat": phone lying face-up with its top edge pointing forward.
 */
export type Mount = 'upright' | 'flat';

export function toVehicle(x: number, y: number, z: number, screenAngle: number, mount: Mount): { long: number; lat: number } {
  if (mount === 'flat') return { long: y, lat: x };
  const a = ((Math.round(screenAngle / 90) * 90) % 360 + 360) % 360;
  const lat = a === 0 ? x : a === 90 ? -y : a === 180 ? -x : y;
  return { long: -z, lat };
}

export const G = 9.80665;
export const isIOS = (): boolean =>
  typeof navigator !== 'undefined' &&
  (/iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));
