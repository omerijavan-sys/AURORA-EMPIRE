import type { Character } from './types';

/** Edge voices offered in the app for the narrator. The first is the default. */
export const VOICES = [
  // Closest of the English Edge voices to the reference video, measured on tone and pitch.
  { id: 'aria', label: 'Lively storyteller', name: 'en-US-AriaNeural', pitch: '-5%' },
  { id: 'emma', label: 'Warm and friendly', name: 'en-US-EmmaMultilingualNeural', pitch: '-4%' },
  { id: 'guy', label: 'Lively man', name: 'en-US-GuyNeural', pitch: '+8%' },
  { id: 'christopher', label: 'Deep and calm', name: 'en-US-ChristopherNeural', pitch: '+0%' },
] as const;
export type VoiceId = (typeof VOICES)[number]['id'];
export const voiceOf = (id: unknown) => VOICES.find((v) => v.id === id) ?? VOICES[0];

/** The voices of the characters. rate is on top of the chosen speed. */
export const CAST_VOICES = {
  hero: { name: 'en-US-BrianNeural', pitch: '+22%', rate: 6 },
  boy: { name: 'en-US-GuyNeural', pitch: '+26%', rate: 6 },
  girl: { name: 'en-US-JennyNeural', pitch: '+16%', rate: 6 },
  kid: { name: 'en-US-AnaNeural', pitch: '+0%', rate: 4 },
  man: { name: 'en-US-RogerNeural', pitch: '+0%', rate: 4 },
  woman: { name: 'en-US-MichelleNeural', pitch: '+0%', rate: 4 },
  grandma: { name: 'en-GB-SoniaNeural', pitch: '-6%', rate: 0 },
  grandpa: { name: 'en-GB-RyanNeural', pitch: '-14%', rate: -4 },
  teacher: { name: 'en-GB-RyanNeural', pitch: '+4%', rate: 4 },
  monster: { name: 'en-US-ChristopherNeural', pitch: '-32%', rate: -2 },
  robot: { name: 'en-US-EricNeural', pitch: '-10%', rate: 0 },
  creature: { name: 'en-US-AnaNeural', pitch: '+18%', rate: 6 },
} as const;
export type CastVoice = keyof typeof CAST_VOICES;
export const isCastVoice = (v: unknown): v is CastVoice => typeof v === 'string' && Object.hasOwn(CAST_VOICES, v);

/** A voice that fits, when nobody chose one. */
export function voiceFor(c: Pick<Character, 'name' | 'creatureType' | 'hairStyle' | 'accessory'>, role = '', n = 0): CastVoice {
  const who = `${c.name} ${role}`.toLowerCase();
  if (c.creatureType === 'monster' || c.creatureType === 'dragon') return 'monster';
  if (c.creatureType === 'robot') return 'robot';
  if (c.creatureType !== 'human') return 'creature';
  if (/grandma|granny|nana|old (woman|lady)/.test(who)) return 'grandma';
  if (/grandpa|old man/.test(who)) return 'grandpa';
  if (/\b(mr|teacher|principal|professor|mayor|judge)\b/.test(who) && !/\b(mrs|ms|miss)\b/.test(who)) return 'teacher';
  if (/\b(mrs|ms|miss|mom|mum|aunt|queen|lady|woman|waitress)\b/.test(who)) return 'woman';
  if (/\b(girl|sister|daughter|princess)\b/.test(who)) return 'girl';
  if (/\b(man|dad|uncle|king|chef|baker|coach|officer|guard|captain|boss|seller)\b/.test(who)) return 'man';
  if (/\b(baby|little)\b/.test(who)) return 'kid';
  if (/\b(boy|brother|son)\b/.test(who)) return 'boy';
  if (c.hairStyle === 'long' || c.hairStyle === 'bun' || c.accessory === 'bow' || c.accessory === 'pearls') return 'girl';
  return (['boy', 'girl', 'kid', 'man'] as const)[n % 4];
}
