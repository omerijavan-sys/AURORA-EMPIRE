/** Cheap capability probe so we can fall back cleanly when WebGL is unavailable. */
export function canUseWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl =
      canvas.getContext('webgl2') ||
      canvas.getContext('webgl') ||
      canvas.getContext('experimental-webgl');
    return !!gl;
  } catch {
    return false;
  }
}

/** Lower particle budgets on small screens / modest hardware. */
export function particleBudget(): number {
  const small = window.innerWidth < 700;
  const cores = navigator.hardwareConcurrency || 4;
  if (small || cores <= 4) return 7000;
  return 14000;
}
