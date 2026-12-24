import type { Effect } from './types';

/** Story formats that work, each with ready premises. The premise becomes the town rule of a series. */
export interface Format { id: string; label: string; emoji: string; premises: Array<[string, Effect]>; /** Something is counted above the hero's head. */ counts?: boolean }
export interface Idea { id: string; format: string; premise: string; /** What we see each time the rule strikes. */ effect?: Effect }

/** Every premise is one plain rule with something to see. */
export const FORMATS: Format[] = [
  { id: 'lie', label: 'The lie that grows', emoji: '🤥', premises: [['lying makes your nose grow', 'nose'], ['every lie makes you float higher', 'float'], ['your shadow turns into a monster when you lie', 'shadow'], ['lying makes your hair grow taller', 'hair']] },
  { id: 'thoughts', label: 'Thoughts you can see', emoji: '💭', premises: [['a bubble above your head shows what you really want', 'bubble'], ['everybody can see your secret wish in a bubble', 'bubble'], ['when you try to be polite, a bubble shows your real thought', 'bubble']] },
  { id: 'stat', label: 'Number above heads', emoji: '🔢', counts: true, premises: [['every kind word gives you a point and makes you glow', 'glow'], ['rude words cost you points and turn you green', 'green'], ['showing off costs you points and makes your head bigger', 'bighead']] },
  { id: 'monster', label: 'Feed the monster', emoji: '👹', premises: [['the monster grows every time somebody screams', 'monster'], ['the monster grows with every snack you give it', 'monster'], ['the monster grows whenever you say no to it', 'monster']] },
  { id: 'swap', label: 'Big and small', emoji: '🔄', premises: [['bossy people shrink', 'tiny'], ['kids who act like grown-ups grow giant', 'giant'], ['whoever laughs at others gets smaller', 'tiny']] },
  { id: 'money', label: 'Money for...', emoji: '💸', premises: [['stolen money gets bigger until you give it back', 'prop'], ['greedy people get a bigger head', 'bighead'], ['every coin you find makes you float', 'float']] },
  { id: 'freeze', label: 'Freeze!', emoji: '🧊', premises: [['telling a secret turns you to ice', 'freeze'], ['whoever breaks a promise freezes', 'freeze'], ['saying the word no turns you to ice', 'freeze']] },
  { id: 'loop', label: 'Again and again', emoji: '🔁', premises: [['the cake gets bigger every time you take a bite', 'prop'], ['every gift you give away comes back bigger', 'prop'], ['every time you say sorry your hair grows', 'hair']] },
  { id: 'secret', label: 'Big secrets', emoji: '🕶️', premises: [['people with a secret start to glow', 'glow'], ['your shadow shows who you really are', 'shadow'], ['hiding something makes your head bigger', 'bighead']] },
  { id: 'rich', label: 'Rich side, poor side', emoji: '🏰', premises: [['the richer you act, the higher you float', 'float'], ['rich people who never share turn green', 'green'], ['the crown gets bigger and heavier every time you give an order', 'prop']] },
  { id: 'wish', label: 'Wishes go wrong', emoji: '🌠', premises: [['everything you wish for comes out too big', 'prop'], ['every wish makes you smaller', 'tiny']] },
  { id: 'size', label: 'Growing and shrinking', emoji: '📏', counts: true, premises: [['being brave makes you grow', 'giant'], ['bragging makes you shrink', 'tiny']] },
  { id: 'jealous', label: 'Green with envy', emoji: '🟢', premises: [['jealous people turn green', 'green'], ['wanting what others have makes your nose grow', 'nose']] },
];

/** The last ten formats and premises are out, so nothing comes round again soon. */
export const REST = 10;

export function nextIdea(history: readonly Idea[], random: () => number = Math.random): Idea {
  const recent = history.slice(-REST);
  const formats = FORMATS.filter((f) => !recent.some((x) => x.format === f.id));
  const format = formats[Math.floor(random() * formats.length)];
  const last = (p: string) => history.findLastIndex((x) => x.premise === p);
  // The premise of this format that was used longest ago, if ever.
  const oldest = Math.min(...format.premises.map(([p]) => last(p)));
  const fresh = format.premises.filter(([p]) => last(p) === oldest);
  const chosen = fresh[Math.floor(random() * fresh.length)];
  return { id: `${format.id}:${format.premises.indexOf(chosen)}`, format: format.id, premise: chosen[0], effect: chosen[1] };
}

export const formatOf = (id: string) => FORMATS.find((f) => f.id === id);
