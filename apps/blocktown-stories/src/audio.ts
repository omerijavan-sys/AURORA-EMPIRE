let context: AudioContext | null = null;

/** Must be called from a click so the browser allows sound. Apart from the 3D engine, which may still be on its way at the first click. */
export function unlockAudio(): AudioContext {
  if (!context || context.state === 'closed') context = new AudioContext();
  void context.resume();
  return context;
}
export function closeAudio() { void context?.close().catch(() => undefined); context = null; }
