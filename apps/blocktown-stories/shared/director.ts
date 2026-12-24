import { HERO, type Action, type Actor, type ShotType, type Character, type Emotion, type Location, type Prop, type Scene, type ShotList } from './types';
import { CREATURE_COLORS, creatureIn } from './creatures';
import { STAT_COLOR } from './stat';

/**
 * Rule-based director. Used when Groq is unreachable or returns unusable JSON,
 * and to fill in anything Groq leaves out. It takes its cast from the script.
 */
const ROLES = ['friend', 'teacher', 'mom', 'dad', 'sister', 'brother', 'neighbor', 'boss', 'baker', 'doctor', 'principal', 'mayor', 'coach', 'classmate', 'stranger', 'girl', 'boy', 'grandma', 'grandpa'];

const LOOKS: Array<Omit<Character, 'id' | 'name' | 'stat' | 'creatureType'>> = [
  { shirtColor: '#ff5a4d', pantsColor: '#3a4a6b', hairColor: '#2b1b12', hairStyle: 'short', skin: '#e8ae7c', accessory: 'none', decal: 'plain' },
  { shirtColor: '#34c759', pantsColor: '#5b4636', hairColor: '#e8b04a', hairStyle: 'long', skin: '#ffd9b3', accessory: 'none', decal: 'heart' },
  { shirtColor: '#ffb020', pantsColor: '#44435a', hairColor: '#141414', hairStyle: 'curly', skin: '#a9714b', accessory: 'glasses', decal: 'lightning' },
  { shirtColor: '#8e4ec6', pantsColor: '#3a4a6b', hairColor: '#8b3a2a', hairStyle: 'flat', skin: '#f6c39a', accessory: 'none', decal: 'hoodie' },
];

/** Only used when the script itself has a grandma. */
const GRANDMA: Partial<Character> = { shirtColor: '#8e4ec6', hairColor: '#f2f2f2', hairStyle: 'bun', accessory: 'glasses', decal: 'dress' };

function castFrom(script: string): Character[] {
  const found = ROLES.filter((r) => new RegExp(`\\b${r}s?\\b`, 'i').test(script)).slice(0, 4);
  const beasts = script.split(/[^A-Za-z-]+/).flatMap((w) => { const type = creatureIn(w); return type ? [type] : []; });
  const kinds = [...new Set(beasts)].slice(0, 2);
  const people = found.length || kinds.length ? found : ['friend'];
  return [
    ...people.map((role, i): Character => ({ ...LOOKS[i], ...(role === 'grandma' ? GRANDMA : {}), id: role, name: role[0].toUpperCase() + role.slice(1), creatureType: 'human', stat: null })),
    ...kinds.map((type): Character => ({ ...LOOKS[0], shirtColor: CREATURE_COLORS[type], id: type, name: type[0].toUpperCase() + type.slice(1), creatureType: type, stat: null })),
  ];
}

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

/** The change a beat says out loud ("plus five", "minus 20"), or 0. */
export function spokenDelta(text: string): number {
  const n = digitsFromWords(text.toLowerCase()).replace(/(\d),(?=\d{3})/g, '$1');
  const m = n.match(/(\bplus|\bminus|(?<![\w])\+|(?<![\w])-)\s*\$?(\d{1,8})\b/);
  return m ? (/plus|\+/.test(m[1]) ? 1 : -1) * Number(m[2]) : 0;
}

const first = <T>(text: string, rules: Array<[RegExp, T]>, fallback: T): T => rules.find(([re]) => re.test(text))?.[1] ?? fallback;

export function directOffline(beats: string[]): ShotList {
  const all = beats.join(' ');
  const extras = castFrom(all);
  const heroName = all.match(/\b(?:I am|I'm|name is)\s+([A-Z][a-z]+)/)?.[1] ?? HERO.name;
  // A floating number only if the narration counts one ("plus twenty").
  const counts = beats.some((b) => spokenDelta(b));
  const stat = counts ? { label: '', value: 0, color: STAT_COLOR, icon: /\$|dollar|money|cash/i.test(all) ? '$' : '' } : null;
  const characters: Character[] = [{ ...HERO, name: heroName, stat }, ...extras];

  let location: Location = 'town';
  let other = extras[0].id;
  const met = new Set<string>();
  const scenes: Scene[] = beats.map((text, i) => {
    const t = text.toLowerCase();
    location = first<Location>(t, [
      [/class|test\b|homework|teacher|desk|math|exam/, 'classroom'],
      [/school\s?yard|recess|playground|hopscotch|at school|lunch/, 'schoolyard'],
      [/home\b|house|garden|fence|neighbo|yard/, 'suburb'],
      [/market|stall|fruit|vegetable|seller|vendor/, 'market'], [/mansion|villa|rich (area|side|street|people)|palace|limousine/, 'richArea'], [/\bpark\b|pond|picnic|bench|playing outside/, 'park'],
      [/town|street|shop|store|bakery|city/, 'town'],
    ], location);
    const beast = creatureIn(text.split(/[^A-Za-z-]+/).find((w) => creatureIn(w)) ?? '');
    const named = extras.find((e) => (beast ? e.creatureType === beast : new RegExp(`\\b${e.id}s?\\b`, 'i').test(text)))?.id;
    if (named) other = named;

    const delta = spokenDelta(text);
    const good = /\b(won|wins?|cheer(ed|s)?|clapped|rich|best|finally)\b/.test(t);
    const bad = /\b(lost|lose|loses|failed?|trip(ped)?|fell|embarrassed|cried|crashed|broke)\b/.test(t);

    const action = first<Action>(t, [
      [/walk(ed|s)? away|left\b|leaves/, 'walkAway'], [/\bran\b|\brun|chase|sprint|escape|flee/, 'run'], [/walk|went to|stroll|arriv/, 'walk'],
      [/laugh|giggl/, 'laugh'], [/cr(y|ied|ies)|tears/, 'cry'], [/mew|jaw/, 'mew'], [/trip|fell|fall|slip|faint/, 'fall'],
      [/jump|leap/, 'jump'], [/danc/, 'dance'], [/wr(ite|ote|itten)|sign/, 'write'], [/thr(ew|ow)|toss|bin\b|trash/, 'throw'],
      [/g(ave|ive|ives)|hand(ed|s)?|letter|paper/, 'handPaper'], [/point|look|see\b|saw/, 'point'], [/don'?t know|whatever|maybe|how\b/, 'shrug'],
      [/oh no|fail|forgot|cringe/, 'facepalm'], [/win|won|yes!|legend|celebrat/, 'celebrate'], [/sat\b|\bsit/, 'sit'], [/stood|stand/, 'standUp'],
      [/stare|serious|boss|cool/, 'armsCrossed'],
    ], i % 4 === 1 ? 'walk' : 'idle');
    const emotion = first<Emotion>(t, [
      [/love|crush|heart/, 'love'], [/gasp|shock|roar|scared|suddenly|what\?|froze|nobody|secret|but then|\?$/, 'shocked'],
      [/angry|mad\b|yell|scream/, 'angry'], [/embarrass|cringe|trip|fell/, 'embarrassed'], [/cool|boss|proud/, 'cool'],
      [/sad|cr(y|ied)|lost|fail|minus/, 'sad'],
    ], delta > 0 || good ? 'cool' : delta < 0 || bad ? 'sad' : 'happy');
    const prop = first<Prop>(t, [
      [/love letter|letter/, 'letter'], [/homework|\ban f\b|grade|test\b/, 'homework'], [/phone|video|text(ed)?|selfie/, 'phone'],
      [/apple/, 'apple'], [/\bpen\b|sign(ed)?/, 'pen'], [/paper|note|list|rule/, 'paper'], [/march|monday|tomorrow|calendar|date|day\b|week/, 'calendar'],
    ], 'none');

    // Only a first wish: the editor turns it into varied shots.
    const cycle: ShotType[] = ['crowdPan', 'closeup', 'twoShot', 'pushIn', 'overShoulder', 'cityWide', 'whipPan'];
    const shotType: ShotType = i === 0 ? 'aerial'
      : i === beats.length - 1 ? 'closeup'
      : action === 'run' ? 'frontTracking'
      : /walk/i.test(action) ? 'sideTracking'
      : delta > 0 || good ? 'orbit'
      : bad || delta < 0 ? 'highAngle'
      : cycle[i % cycle.length];

    const actors: Actor[] = [{ id: 'hero', action, emotion, statDelta: stat && delta ? delta : null }];
    if (!(shotType === 'closeup' && !named)) {
      const reaction: Action = delta > 0 || good ? 'celebrate' : delta < 0 || bad ? 'laugh' : named ? 'armsCrossed' : 'idle';
      const kind = extras.find((e) => e.id === other)?.creatureType ?? 'human';
      const wild: Action = /roar|growl|scream|howl/.test(t) || !met.has(other) ? 'roar' : action === 'run' || /chas/.test(t) ? 'chase' : kind === 'slime' ? 'hop' : 'stomp';
      met.add(other);
      actors.push({ id: other, action: kind !== 'human' ? wild : action === 'walk' || action === 'run' ? action : reaction, emotion: delta > 0 || good ? 'shocked' : 'happy', statDelta: null });
    }
    return { text, location, actors, prop, shotType, cameraMove: 'static', focusCharacter: 'hero', secondaryCharacter: actors[1]?.id ?? null, duration: 2.2, transition: 'cut' };
  });
  return { title: beats[0]?.split(' ').slice(0, 7).join(' ') ?? 'BlockTown Story', characters, scenes };
}
