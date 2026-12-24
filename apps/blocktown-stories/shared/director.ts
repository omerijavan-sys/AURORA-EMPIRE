import { HERO, type Action, type Actor, type CameraKind, type Character, type Emotion, type Location, type Prop, type Scene, type ShotList } from './types';

/**
 * Rule-based director. Used when Groq is unreachable or returns unusable JSON,
 * and to fill in anything Groq leaves out.
 */
const CAST: Array<{ re: RegExp; c: Character }> = [
  { re: /\bgrand(ma|mother)\b|\bgranny\b|\bnana\b/i, c: { id: 'grandma', name: 'Grandma', shirtColor: '#8e4ec6', pantsColor: '#6b3a9c', hairColor: '#f4f4f4', hairStyle: 'bun', skin: '#f6c39a', accessory: 'pearls', score: 99000, decal: 'dress' } },
  { re: /\bcool (guy|kid)\b|\brizz|\bbully\b|\bmax\b|\bchad\b/i, c: { id: 'max', name: 'Max', shirtColor: '#1b1b22', pantsColor: '#30303a', hairColor: '#141414', hairStyle: 'short', skin: '#e8ae7c', accessory: 'sunglasses', score: 42000, decal: 'hoodie' } },
  { re: /\bteacher\b|\bprincipal\b|\bmr\.|\bmrs\./i, c: { id: 'teacher', name: 'Teacher', shirtColor: '#1f9d8b', pantsColor: '#44435a', hairColor: '#5a3b28', hairStyle: 'short', skin: '#c98a5e', accessory: 'glasses', score: 25000, decal: 'plain' } },
  { re: /\bgirl\b|\bcrush\b|\blily\b|\bshe\b/i, c: { id: 'lily', name: 'Lily', shirtColor: '#ff6fae', pantsColor: '#7b4bb7', hairColor: '#f0b23e', hairStyle: 'long', skin: '#ffd9b3', accessory: 'bow', score: 61000, decal: 'heart' } },
  { re: /\bbaby\b|\bbrother\b|\bfriend\b|\bbro\b|\bdad\b|\bmom\b/i, c: { id: 'sam', name: 'Sam', shirtColor: '#34c759', pantsColor: '#5b4636', hairColor: '#2b1b12', hairStyle: 'curly', skin: '#a9714b', accessory: 'cap', score: 12000, decal: 'lightning' } },
];

const SMALL = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];

/** Rewrites spoken numbers ("ten thousand") as digits. */
export function digitsFromWords(text: string): string {
  const word = `(?:${[...SMALL, ...TENS, 'hundred', 'thousand', 'million'].join('|')})`;
  return text.replace(new RegExp(`\\b${word}(?:[\\s-]+${word})*\\b`, 'gi'), (match) => {
    let total = 0, current = 0;
    for (const w of match.toLowerCase().split(/[\s-]+/)) {
      if (SMALL.includes(w)) current += SMALL.indexOf(w);
      else if (TENS.includes(w)) current += (TENS.indexOf(w) + 2) * 10;
      else if (w === 'hundred') current = (current || 1) * 100;
      else { total += (current || 1) * (w === 'thousand' ? 1000 : 1e6); current = 0; }
    }
    return String(total + current);
  });
}

/** The aura change a beat says out loud ("plus five thousand"), or 0. */
export function spokenDelta(text: string): number {
  const n = digitsFromWords(text.toLowerCase()).replace(/(\d),(?=\d{3})/g, '$1');
  const m = n.match(/(\bplus|\bminus|\bgain(?:ed)?|\blost|\blose[sd]?|\bearn(?:ed)?|\+|(?<![\w])-)\s*(\d{2,8})\b/);
  return m ? (/plus|gain|earn|\+/.test(m[1]) ? 1 : -1) * Number(m[2]) : 0;
}

const first = <T>(text: string, rules: Array<[RegExp, T]>, fallback: T): T => rules.find(([re]) => re.test(text))?.[1] ?? fallback;

export function directOffline(beats: string[]): ShotList {
  const all = beats.join(' ');
  const extras = CAST.filter((x) => x.re.test(all)).map((x) => ({ ...x.c }));
  if (!extras.length) extras.push({ ...CAST[1].c }, { ...CAST[0].c });
  const heroName = all.match(/\bhero,?\s+([A-Z][a-z]+)/)?.[1] ?? all.match(/\b(?:I am|I'm|name is)\s+([A-Z][a-z]+)/)?.[1] ?? HERO.name;
  const characters: Character[] = [{ ...HERO, name: heroName }, ...extras];

  let location: Location = 'town';
  let other = extras[0].id;
  const scenes: Scene[] = beats.map((text, i) => {
    const t = text.toLowerCase();
    location = first<Location>(t, [
      [/class|test\b|homework|teacher|desk|math|exam/, 'classroom'],
      [/school\s?yard|recess|playground|hopscotch|at school|lunch/, 'schoolyard'],
      [/home\b|house|garden|fence|neighbo|yard|grandma/, 'suburb'],
      [/town|street|shop|store|bakery|market|city/, 'town'],
    ], location);
    const named = CAST.find((x) => x.re.test(text) && extras.some((e) => e.id === x.c.id))?.c.id;
    if (named) other = named;

    // Only an explicit gain or loss changes a score; "my grandma has 99,000" does not.
    const n = digitsFromWords(t).replace(/(\d),(?=\d{3})/g, '$1');
    const said = spokenDelta(text);
    const gain = /\b(gain(s|ed)?|plus|earned|boost(ed)?|sky ?rocketed|went up|cheer(ed)?|clapped|legend|respect)\b|\+\d/.test(n);
    const loss = /\b(lost|lose|loses|minus|dropped|negative|fail(ed)?|trip(ped)?|fell|embarrassed|cried|crashed|went down)\b/.test(n);
    let delta = 0;
    if (said) delta = said;
    else if (gain) delta = 1000 * (1 + (i % 4));
    else if (loss) delta = -500 * (1 + (i % 5));

    const action = first<Action>(t, [
      [/walk(ed|s)? away|left\b|leaves/, 'walkAway'], [/\bran\b|\brun|chase|sprint/, 'run'], [/walk|went to|stroll|arriv/, 'walk'],
      [/laugh|giggl/, 'laugh'], [/cr(y|ied|ies)|tears/, 'cry'], [/mew|jaw/, 'mew'], [/trip|fell|fall|slip|faint/, 'fall'],
      [/jump|leap/, 'jump'], [/danc/, 'dance'], [/wr(ite|ote|itten)|sign/, 'write'], [/thr(ew|ow)|toss|bin\b|trash/, 'throw'],
      [/g(ave|ive|ives)|hand(ed|s)?|letter|paper/, 'handPaper'], [/point|look|see\b|saw/, 'point'], [/don'?t know|whatever|maybe|how\b/, 'shrug'],
      [/oh no|fail|forgot|cringe/, 'facepalm'], [/win|won|yes!|legend|celebrat/, 'celebrate'], [/sat\b|\bsit/, 'sit'], [/stood|stand/, 'standUp'],
      [/stare|serious|boss|cool/, 'armsCrossed'],
    ], i % 4 === 1 ? 'walk' : 'idle');
    const emotion = first<Emotion>(t, [
      [/love|crush|heart/, 'love'], [/gasp|shock|suddenly|what\?|froze|nobody|secret|but then|\?$/, 'shocked'],
      [/angry|mad\b|yell|scream/, 'angry'], [/embarrass|cringe|trip|fell/, 'embarrassed'], [/cool|sigma|mew|aura king|boss/, 'cool'],
      [/sad|cr(y|ied)|lost|fail|zero|\b0\b|minus/, 'sad'],
    ], delta > 0 ? 'cool' : delta < 0 ? 'sad' : 'happy');
    const prop = first<Prop>(t, [
      [/love letter|letter/, 'letter'], [/homework|\ban f\b|grade|test\b/, 'homework'], [/phone|video|text(ed)?|selfie/, 'phone'],
      [/apple/, 'apple'], [/\bpen\b|sign(ed)?/, 'pen'], [/paper|note|list|rule/, 'paper'], [/march|monday|tomorrow|calendar|date|day\b|week/, 'calendar'],
    ], 'none');

    const cycle: CameraKind[] = ['wide', 'closeup', 'tracking', 'lowAngle', 'overShoulder', 'closeup', 'topDown'];
    const camera: CameraKind = i === 0 ? 'wide'
      : i === beats.length - 1 ? 'closeup'
      : /walk|run/i.test(action) ? 'tracking'
      : delta > 0 ? 'lowAngle'
      : cycle[i % cycle.length];

    const actors: Actor[] = [{ id: 'hero', action, emotion, scoreDelta: delta }];
    if (!(camera === 'closeup' && !named)) {
      const reaction: Action = delta > 0 ? 'celebrate' : delta < 0 ? 'laugh' : named ? 'armsCrossed' : 'idle';
      actors.push({ id: other, action: action === 'walk' || action === 'run' ? action : reaction, emotion: delta < 0 ? 'happy' : delta > 0 ? 'shocked' : 'happy', scoreDelta: 0 });
    }
    return { text, location, actors, camera, prop };
  });
  return { title: beats[0]?.split(' ').slice(0, 7).join(' ') ?? 'BlockTown Story', characters, scenes };
}
