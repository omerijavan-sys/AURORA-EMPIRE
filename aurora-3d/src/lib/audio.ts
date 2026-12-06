/**
 * Optional ambient drone, synthesised with the Web Audio API (no audio files).
 * It is OFF by default and only ever starts from a user gesture (the SOUND pill).
 */
const ROOTS = [55, 61.74, 65.41, 73.42, 82.41, 87.31, 98]; // one root per step

class Ambient {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private filter: BiquadFilterNode | null = null;
  private oscs: OscillatorNode[] = [];
  private running = false;

  start(): void {
    if (this.running) return;
    const Ctor: typeof AudioContext | undefined =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;

    if (!this.ctx) {
      const ctx = new Ctor();
      const master = ctx.createGain();
      master.gain.value = 0;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 520;
      filter.Q.value = 0.8;

      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      lfo.frequency.value = 0.07;
      lfoGain.gain.value = 220;
      lfo.connect(lfoGain).connect(filter.frequency);
      lfo.start();

      const ratios = [1, 1.5, 2, 3.01];
      const gains = [0.5, 0.32, 0.22, 0.1];
      this.oscs = ratios.map((r, i) => {
        const o = ctx.createOscillator();
        o.type = i === 0 ? 'sine' : 'triangle';
        o.frequency.value = ROOTS[0] * r;
        o.detune.value = (i - 1.5) * 6;
        const g = ctx.createGain();
        g.gain.value = gains[i];
        o.connect(g).connect(filter);
        o.start();
        return o;
      });

      filter.connect(master).connect(ctx.destination);
      this.ctx = ctx;
      this.master = master;
      this.filter = filter;
    }

    void this.ctx.resume();
    this.master!.gain.cancelScheduledValues(this.ctx.currentTime);
    this.master!.gain.linearRampToValueAtTime(0.05, this.ctx.currentTime + 1.6);
    this.running = true;
  }

  stop(): void {
    if (!this.running || !this.ctx || !this.master) return;
    const t = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(t);
    this.master.gain.linearRampToValueAtTime(0, t + 0.8);
    this.running = false;
    window.setTimeout(() => {
      if (!this.running) void this.ctx?.suspend();
    }, 900);
  }

  /** Glide the drone to a new root so each chapter has its own tone. */
  setStep(step: number): void {
    if (!this.ctx || !this.filter) return;
    const root = ROOTS[Math.min(step, ROOTS.length - 1)];
    const ratios = [1, 1.5, 2, 3.01];
    const t = this.ctx.currentTime;
    this.oscs.forEach((o, i) => o.frequency.linearRampToValueAtTime(root * ratios[i], t + 1.8));
    this.filter.frequency.linearRampToValueAtTime(420 + step * 90, t + 1.8);
  }
}

export const ambient = new Ambient();
