import type { CreatureType } from './types';

/** Words that mean a character is not a person. */
const KINDS: Array<[RegExp, Exclude<CreatureType, 'human'>]> = [
  [/\b(dragon|dinosaur|dino|t-?rex|wyvern)s?\b/i, 'dragon'],
  [/\b(ghost|spirit|phantom|poltergeist)s?\b/i, 'ghost'],
  [/\b(slime|blob|jelly)s?\b/i, 'slime'],
  [/\b(spider|tarantula)s?\b/i, 'spider'],
  [/\b(robot|android|cyborg|droid)s?\b/i, 'robot'],
  [/\b(monster|beast|ogre|troll|yeti|bigfoot|cyclops|demon|alien|kraken|godzilla)s?\b/i, 'monster'],
  [/\b(dog|puppy|puppies|wolf|wolves|fox)s?\b/i, 'dog'],
  [/\b(cat|kitten|kitty|lion|tiger)s?\b/i, 'cat'],
];

export function creatureIn(text: string): Exclude<CreatureType, 'human'> | null {
  if (/^(mr|mrs|ms|miss|dr)\b/i.test(text.trim())) return null;
  return KINDS.find(([re]) => re.test(text))?.[1] ?? null;
}

/** Body colour when the director gives none. */
export const CREATURE_COLORS: Record<Exclude<CreatureType, 'human'>, string> = {
  monster: '#7a3ff0', dragon: '#e2452f', ghost: '#c3dcff', slime: '#35d07f', spider: '#3b2a55', robot: '#8fa3bd', dog: '#c98545', cat: '#f29a3f',
};

/** Height next to the hero (hero = 1). */
export function creatureSize(type: CreatureType, name: string): number {
  const base = { human: 1, monster: 1.9, dragon: 1.95, ghost: 1.05, slime: 0.75, spider: 0.8, robot: 1.12, dog: 0.52, cat: 0.44 }[type];
  if (type === 'human' || base > 1.5) return base;
  return /giant|huge|big|mega|king|queen/i.test(name) ? Math.max(1.6, base * 1.7) : base;
}
