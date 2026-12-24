import type { Action, Effect, Location, Prop } from './types';

/**
 * Everything the stage can show, and the words for it. The writer's rules, the
 * script checker and the 3D models all use this one list, so a line can never
 * talk about something that is not in the picture.
 */
type Kind = 'hand' | 'stand' | 'ride';
interface About { kind: Kind; /** What it is called in a script. */ words: string; food?: boolean; opens?: boolean; worn?: boolean }
const hand = (words: string, more: Partial<About> = {}): About => ({ kind: 'hand', words, ...more });
const stand = (words: string, more: Partial<About> = {}): About => ({ kind: 'stand', words, ...more });

export const THINGS: Record<Exclude<Prop, 'none'>, About> = {
  paper: hand('papers?|notes?|lists?|tests?|contracts?'), pen: hand('pens?|pencils?'), letter: hand('letters?|envelopes?', { opens: true }), phone: hand('phones?|selfies?|videos?'),
  apple: hand('apples?', { food: true }), homework: hand('homework'), calendar: hand('calendars?'),
  mailbox: stand('mail ?box(?:es)?|post ?box(?:es)?', { opens: true }), croissant: hand('croissants?', { food: true }), bike: { kind: 'ride', words: 'bikes?|bicycles?' }, ball: hand('balls?|football|basketball'),
  feather: hand('feathers?'), money: hand('money|cash|dollars?|bucks'), coin: hand('coins?'), book: hand('books?|notebooks?|diary|diaries', { opens: true }), door: stand('doors?', { opens: true }),
  trashcan: stand('trash ?cans?|garbage cans?|bins?|trash|garbage', { opens: true }), sign: stand('signs?'), gift: hand('gifts?|presents?|gift box(?:es)?|box(?:es)?', { opens: true }), key: hand('keys?'),
  crown: hand('crowns?', { worn: true }), sunglasses: hand('sunglasses|shades', { worn: true }), cake: hand('cakes?|cupcakes?', { food: true }), pizza: hand('pizzas?', { food: true }),
  icecream: hand('ice ?-?creams?', { food: true }), banana: hand('bananas?', { food: true }), burger: hand('burgers?|hamburgers?', { food: true }), cookie: hand('cookies?', { food: true }), egg: hand('eggs?', { food: true }),
  candy: hand('candy|candies|lollipops?|sweets', { food: true }), balloon: hand('balloons?'), backpack: hand('backpacks?|school ?bags?|bags?', { opens: true }), mirror: hand('mirrors?'), clock: hand('clocks?|alarms?'),
  flower: hand('flowers?|roses?'), trophy: hand('troph(?:y|ies)|gold cup'), camera: hand('cameras?'), bell: hand('bells?'), hat: hand('hats?|caps?', { worn: true }), umbrella: hand('umbrellas?', { opens: true }),
  microphone: hand('microphones?|mics?'), potion: hand('potions?|bottles?|drinks?|juice', { food: true }), bench: stand('bench(?:es)?'), tree: stand('trees?'),
  car: { kind: 'ride', words: 'cars?|taxis?|jeep' }, bed: stand('beds?'), chest: stand('chests?|treasures?', { opens: true }), sword: hand('swords?'), fire: stand('fires?|campfire|bonfire'), bread: hand('bread|toast|sandwich(?:es)?', { food: true }), fish: hand('fish', { food: true }),
};
export type RealProp = keyof typeof THINGS;
const WORDS = (Object.keys(THINGS) as RealProp[]).map((p) => [p, new RegExp(`\\b(?:${THINGS[p].words})\\b`, 'gi')] as const);

/** Things named in a text, in the order they are said. */
export function thingsIn(text: string): RealProp[] {
  const found: Array<[number, RealProp]> = [];
  for (const [p, re] of WORDS) for (const m of text.matchAll(re)) {
    // "Trash can" is one thing; "I present" and "sign here" are not things at all.
    if (p === 'gift' && /^present/i.test(m[0]) && !/\b(a|the|my|your|his|her|this|that|no|birthday|big|giant)\s+(\w+\s+)?$/i.test(text.slice(0, m.index))) continue;
    if (p === 'sign' && /^\s+(here|this|it|the)\b/i.test(text.slice(m.index + m[0].length))) continue;
    if (p === 'book' && /^book$/i.test(m[0]) && /\bto\s+$/i.test(text.slice(0, m.index))) continue;
    found.push([m.index, p]);
    break;
  }
  return found.sort((a, b) => a[0] - b[0]).map(([, p]) => p);
}

/** Actions that need something in the hands, on the head or underneath. */
export const THING_ACTIONS: ReadonlySet<Action> = new Set<Action>(['hold', 'throw', 'catch', 'eat', 'open', 'ride', 'drop', 'give', 'take', 'wear']);
export function canDo(action: Action, prop: Prop): boolean {
  if (!THING_ACTIONS.has(action)) return true;
  if (prop === 'none') return false;
  const x = THINGS[prop];
  if (action === 'eat') return !!x.food;
  if (action === 'ride') return x.kind === 'ride';
  if (action === 'open') return !!x.opens;
  if (action === 'wear') return !!x.worn;
  return x.kind === 'hand';
}
const VERBS: Array<[RegExp, Action]> = [
  [/\b(eat|eats|eating|ate|bite|bites|bit|taste|tasted|chew|chewed|swallow(ed)?|drink|drank|sip)\b/i, 'eat'], [/\b(ride|rides|riding|rode|pedal(ing)?|drives?|drove|driving|borrow(ed)? (the|a|your|his|her|this) (bike|bicycle))\b/i, 'ride'],
  [/\b(throw|throws|threw|toss|tossed|tosses|kick|kicked)\b/i, 'throw'], [/\b(catch|catches|caught)\b/i, 'catch'], [/\b(open|opens|opened)\b/i, 'open'], [/\b(drop|drops|dropped)\b/i, 'drop'],
  [/\b(wear|wears|wore|put(s|ting)? on|try on)\b/i, 'wear'], [/\b(give you|gave you|here is|here's|take this|have this|for you)\b/i, 'give'], [/\b(give (me|it)( back)?|hand it over|i('ll| will)? take|steal|stole|grab(bed)?|mine now)\b/i, 'take'],
];
const HANDS_OVER = /\b(here is|here's|take this|have this|have it|for you|give you|i got you)\b/i;
/**
 * What the words say happens to a thing. Somebody who talks only does what they
 * say about themselves: "I ate it" is eating, "your nose ate it" is not.
 */
export function actionIn(text: string, prop: Prop, told = false): Action | null {
  if (/\b(not|don'?t|didn'?t|never|can'?t|won'?t|did you|do you|who|if)\b/i.test(text)) return null;
  if (!told) {
    if (/^\W*(\w+, )?(catch|here)\b/i.test(text) && canDo('throw', prop)) return /catch/i.test(text) ? 'throw' : 'give';
    if (HANDS_OVER.test(text) && canDo('give', prop)) return 'give';
    if (/\b(give me|hand it over|give (it|that|this) (back|to me)|mine now)\b/i.test(text) && canDo('take', prop)) return 'take';
    // The verb has to be mine: "I", "we" or "let me" right before it.
    const mine = text.match(/\b(?:i|i'll|i'm|i've|we|we're|let me)\b(.{0,34})/i);
    if (!mine) return null;
    text = mine[1].split(/[.!?,]/)[0];
  }
  return VERBS.find(([re, a]) => re.test(text) && canDo(a, prop))?.[1] ?? null;
}

/* ---------- places ---------- */

/** Places people may name, and the sets that show them. The first is the one we cut to. */
const PLACE_WORDS: Array<[RegExp, Location[]]> = [
  [/\bbaker(y|ies)\b/i, ['bakery']], [/\btown ?hall\b|\bcity hall\b/i, ['townHall']], [/\b(class|classroom)\b/i, ['classroom']], [/\bschool ?yard|playground\b/i, ['schoolyard']], [/\bschool\b/i, ['schoolyard', 'classroom']],
  [/\bpark\b/i, ['park']], [/\bmarket\b/i, ['market']], [/\b(mansion|palace)\b/i, ['richArea']], [/\b(home|living room|sofa|couch)\b/i, ['home', 'suburb']], [/\bhouse\b/i, ['suburb', 'home', 'richArea']],
  [/\b(shop|store|street)\b/i, ['town', 'market', 'bakery', 'townHall']],
];
/** Where a line has to play because of what it says, or null if anywhere will do. */
export function placeIn(text: string, now: Location): Location | null {
  // "Run to the park!" is said before anybody is there.
  if (headed(text)) return null;
  const hit = PLACE_WORDS.find(([re]) => re.test(text));
  return !hit ? null : hit[1].includes(now) ? now : hit[1][0];
}
/** Where people say they go next: "Run to the park!" */
export function headed(text: string): Location | null {
  const to = text.match(/\b(?:to|into|for) (?:the |my |your |our )?([\w ]+)/i)?.[1];
  return (/\b(go|going|run|come|get|race|ride|back|follow|meet|off|move|walk|drive|leave|head|straight|bring|take)\b/i.test(text) && to && PLACE_WORDS.find(([re]) => re.test(to))?.[1][0]) || null;
}
export const PLACE_SIGNS: Record<Location, string> = {
  town: 'MAIN STREET', market: 'MARKET', richArea: 'RICH STREET', park: 'CITY PARK', suburb: 'HOME STREET', schoolyard: 'SCHOOL', classroom: 'CLASS 1A', bakery: 'BAKERY', townHall: 'TOWN HALL', home: 'HOME SWEET HOME',
};

/* ---------- what the rule does ---------- */

/** For the writer: what we see each time the rule strikes. */
export const EFFECT_NOTES: Record<Exclude<Effect, 'none'>, string> = {
  nose: 'the nose grows longer', bighead: 'the head gets bigger', giant: 'the whole person grows', tiny: 'the whole person shrinks', hair: 'the hair grows taller', float: 'the person floats up off the ground', green: 'the skin turns green',
  freeze: 'the person turns to ice', glow: 'the person starts to glow', shadow: 'the shadow behind them grows into a big dark monster shape', bubble: 'a thought bubble above the head shows the thing they secretly think of', monster: 'the monster grows', prop: 'the thing in their hands gets bigger',
};
/** The effect that fits a rule somebody typed. */
export function effectFor(rule: string): Effect {
  const t = rule.toLowerCase();
  const list: Array<[RegExp, Effect]> = [
    [/nose/, 'nose'], [/head (gets|grows|is)|big(ger)? head/, 'bighead'], [/hair/, 'hair'], [/monster|beast/, 'monster'], [/shadow/, 'shadow'], [/thought|think|mind|secret(ly)? want/, 'bubble'], [/float|fly|flies|lift/, 'float'], [/freez|frozen|\bice\b|stops? moving/, 'freeze'],
    [/green|colou?r/, 'green'], [/glow|shine|light up/, 'glow'], [/shrink|smaller|tiny/, 'tiny'], [/(food|bite|eat|touch|thing|snack|cake|croissant|pizza|cookie|money|wish|write|draw).*(big|grow|giant|huge|double)|(bigger|giant) (food|snack)/, 'prop'], [/grow|tall|giant|bigger/, 'giant'],
  ];
  return list.find(([re]) => re.test(t))?.[1] ?? 'none';
}
