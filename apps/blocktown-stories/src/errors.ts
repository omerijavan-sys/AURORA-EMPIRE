/** The voice failed even after retries. The person decides what happens next. */
export class VoiceError extends Error {}
/** No way to encode here: the caller may film the preview in real time instead. */
export class NoEncoder extends Error {}
export class Stopped extends Error {}
