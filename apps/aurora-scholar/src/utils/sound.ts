let ctx: AudioContext | null = null;
const AC = (): typeof AudioContext | undefined => window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;

/** Call from a tap so the browser allows sound later. */
export function unlockAudio(): void {
  try {
    const A = AC();
    if (!A) return;
    ctx = ctx ?? new A();
    if (ctx.state === 'suspended') void ctx.resume();
  } catch {
    /* ignore */
  }
}

export function chime(times = 3): void {
  try {
    if (!ctx) return;
    for (let i = 0; i < times; i++) {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      const t0 = ctx.currentTime + i * 0.28;
      o.type = 'sine';
      o.frequency.value = i === times - 1 ? 988 : 784;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(0.25, t0 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.24);
      o.connect(g).connect(ctx.destination);
      o.start(t0);
      o.stop(t0 + 0.26);
    }
  } catch {
    /* ignore */
  }
  try {
    navigator.vibrate?.([200, 100, 200]);
  } catch {
    /* ignore */
  }
}
