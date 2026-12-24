/** Edge voices offered in the app. The first is the default. */
export const VOICES = [
  // Closest of the English Edge voices to the reference video, measured on tone and pitch.
  { id: 'aria', label: 'Lively storyteller', name: 'en-US-AriaNeural', pitch: '-5%' },
  { id: 'emma', label: 'Warm and friendly', name: 'en-US-EmmaMultilingualNeural', pitch: '-4%' },
  { id: 'guy', label: 'Lively man', name: 'en-US-GuyNeural', pitch: '+8%' },
  { id: 'christopher', label: 'Deep and calm', name: 'en-US-ChristopherNeural', pitch: '+0%' },
] as const;
export type VoiceId = (typeof VOICES)[number]['id'];
export const voiceOf = (id: unknown) => VOICES.find((v) => v.id === id) ?? VOICES[0];
