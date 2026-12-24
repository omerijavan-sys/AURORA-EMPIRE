import type { Character } from './types';

/**
 * Edge voices offered in the app for the narrator. The first is the default. Each has a sample in public/voices that people
 * can listen to before they choose: run "npm run voices" after a change here.
 */
export const VOICES = [
  // The two English Edge voices closest to the reference video, measured sound by sound on the same words. It is a tie.
  { id: 'aria', label: 'Viral storyteller', about: 'Woman, American', name: 'en-US-AriaNeural', pitch: '-5%', group: 'Like the viral story videos', lang: 'en' },
  { id: 'ava', label: 'Viral storyteller 2', about: 'Woman, American', name: 'en-US-AvaMultilingualNeural', pitch: '+0%', group: 'Like the viral story videos', lang: 'en' },
  { id: 'asilia', label: 'Kenyan storyteller', about: 'Woman, Kenyan English', name: 'en-KE-AsiliaNeural', pitch: '+0%', group: 'African English', lang: 'en' },
  { id: 'chilemba', label: 'Kenyan presenter', about: 'Man, Kenyan English', name: 'en-KE-ChilembaNeural', pitch: '+0%', group: 'African English', lang: 'en' },
  { id: 'ezinne', label: 'Nigerian storyteller', about: 'Woman, Nigerian English', name: 'en-NG-EzinneNeural', pitch: '+0%', group: 'African English', lang: 'en' },
  { id: 'zuri', label: 'Swahili storyteller', about: 'Woman, for scripts in Swahili', name: 'sw-KE-ZuriNeural', pitch: '+0%', group: 'Swahili', lang: 'sw' },
  { id: 'rafiki', label: 'Swahili presenter', about: 'Man, for scripts in Swahili', name: 'sw-KE-RafikiNeural', pitch: '+0%', group: 'Swahili', lang: 'sw' },
  { id: 'emma', label: 'Warm and friendly', about: 'Woman, American', name: 'en-US-EmmaMultilingualNeural', pitch: '-4%', group: 'American', lang: 'en' },
  { id: 'andrew', label: 'Warm and confident', about: 'Man, American', name: 'en-US-AndrewMultilingualNeural', pitch: '+0%', group: 'American', lang: 'en' },
  { id: 'brian', label: 'Easygoing', about: 'Man, American', name: 'en-US-BrianMultilingualNeural', pitch: '+0%', group: 'American', lang: 'en' },
  { id: 'guy', label: 'Lively man', about: 'Man, American', name: 'en-US-GuyNeural', pitch: '+8%', group: 'American', lang: 'en' },
  { id: 'christopher', label: 'Deep and calm', about: 'Man, American', name: 'en-US-ChristopherNeural', pitch: '+0%', group: 'American', lang: 'en' },
  { id: 'steffan', label: 'News reader', about: 'Man, American', name: 'en-US-SteffanNeural', pitch: '+0%', group: 'American', lang: 'en' },
  { id: 'ana', label: 'Little girl', about: 'Child, American', name: 'en-US-AnaNeural', pitch: '+0%', group: 'American', lang: 'en' },
  { id: 'sonia', label: 'British lady', about: 'Woman, British', name: 'en-GB-SoniaNeural', pitch: '+0%', group: 'British', lang: 'en' },
  { id: 'ryan', label: 'British gentleman', about: 'Man, British', name: 'en-GB-RyanNeural', pitch: '+0%', group: 'British', lang: 'en' },
] as const;
/** What the samples say. */
export const SAMPLE = {
  en: 'In this town, every lie makes your nose grow! So nobody wanted to answer when Grandma asked about her cake.',
  sw: 'Katika mji huu, kila uongo unafanya pua yako ikue! Kwa hivyo hakuna aliyetaka kujibu Bibi alipouliza kuhusu keki yake.',
} as const;
export type VoiceId = (typeof VOICES)[number]['id'];
export const voiceOf = (id: unknown) => VOICES.find((v) => v.id === id) ?? VOICES[0];
/** Who steps in when a voice does not answer: somebody who speaks the same language. */
export const standIn = (id: VoiceId) => VOICES.find((v) => v.id !== id && v.lang === voiceOf(id).lang)!;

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
