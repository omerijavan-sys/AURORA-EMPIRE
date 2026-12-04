/** Aurora co-pilot: thin wrapper over the Web Speech API (speechSynthesis). */
class Voice {
  enabled = true;
  private unlocked = false;
  private preferred: SpeechSynthesisVoice | null = null;

  get supported(): boolean {
    return typeof window !== 'undefined' && 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
  }

  /** Must run inside a tap: iOS and Chrome only allow speech after a user gesture. */
  unlock(): void {
    if (!this.supported || this.unlocked) return;
    this.unlocked = true;
    try {
      const u = new SpeechSynthesisUtterance(' ');
      u.volume = 0;
      window.speechSynthesis.speak(u);
    } catch {
      /* ignore */
    }
  }

  private pick(): SpeechSynthesisVoice | null {
    if (this.preferred) return this.preferred;
    const voices = window.speechSynthesis.getVoices();
    if (!voices.length) return null;
    const en = voices.filter((v) => /^en[-_]/i.test(v.lang));
    const want = ['Daniel', 'Google UK English Male', 'Alex', 'Arthur', 'Oliver', 'Microsoft Guy', 'Google UK English Female'];
    for (const w of want) {
      const hit = en.find((v) => v.name.includes(w));
      if (hit) return (this.preferred = hit);
    }
    return (this.preferred = en[0] ?? null);
  }

  say(text: string, interrupt = false): void {
    if (!this.enabled || !this.supported) return;
    try {
      if (interrupt) window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      const v = this.pick();
      if (v) u.voice = v;
      u.lang = v?.lang ?? 'en-GB';
      u.rate = 1.02;
      u.pitch = 0.75;
      window.speechSynthesis.speak(u);
    } catch {
      /* ignore */
    }
  }

  stop(): void {
    if (this.supported) window.speechSynthesis.cancel();
  }
}
export const voice = new Voice();

const WORD: Record<number, string> = { 30: 'thirty', 60: 'sixty', 100: 'one hundred' };
export const splitLine = (target: number, seconds: number, pb: boolean): string =>
  `Zero to ${WORD[target] ?? target}, ${seconds.toFixed(2)} seconds.${pb ? ' New personal best.' : ''}`;
