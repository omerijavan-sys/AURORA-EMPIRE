import { creatureIn } from './creatures';
import { digitsFromWords, spokenDelta } from './director';
import { emojiIn } from './pictures';
import { NARRATOR, personFrom, personIn, tuneLine, type Person, type Play } from './play';
import { THINGS, canDo, thingsIn, type RealProp } from './things';
import { ACTIONS, EMOTIONS, HERO, LOCATIONS, PROPS, SKIES, type Action, type Effect, type Emotion, type Line, type Location, type Prop, type Reaction, type Sky } from './types';
import { splitWords } from './text';

/**
 * A told story: one narrator, no "Name:" in front of the lines. Works out for every
 * moment who does what, to whom, with what and where, so that the picture shows
 * the events while they are told. The AI director's notes go on top of this.
 */

/* ---------- moments ---------- */

const JOIN = /^(and|then|but|so|while|until|because|when|before|after|as|where|who)$/i;
/** Hardly anything to see: only if nothing else happens. */
const WEAK: ReadonlySet<Action> = new Set<Action>(['hold', 'talk', 'think', 'armsCrossed', 'point']);
/** The first thing somebody does in these words. */
function deedIn(text: string): { deed: Deed; at: number } | null {
  const all = DEEDS.flatMap((deed, n) => { const m = text.match(deed[0]); return m && !NOT.test(text.slice(Math.max(0, m.index! - 24), m.index! + 1)) ? [{ deed, at: m.index!, n: n + (WEAK.has(deed[1]) ? 1000 : 0) }] : []; });
  return all.sort((a, b) => Number(a.n > 999) - Number(b.n > 999) || a.at - b.at || a.n - b.n)[0] ?? null;
}
/** One thing that happens = one moment. No word is lost or changed. */
export function moments(script: string, max = 14): string[] {
  const words = splitWords(script), out: string[][] = [];
  let cur: string[] = [], quoted = false;
  words.forEach((w, i) => {
    const rest = words.slice(i), end = rest.findIndex((x) => /[.!?…]["'”’)]*$/.test(x));
    const left = end < 0 ? rest.length : end + 1;
    if (!quoted && JOIN.test(w) && cur.length >= 3 && left >= 4 && VERB.test(rest.slice(1, Math.min(left, 8)).join(' '))) { out.push(cur); cur = []; }
    cur.push(w);
    if (/^["“]/.test(w)) quoted = true;
    if (/["”][.,!?;:]*$/.test(w)) quoted = false;
    const stop = /[.!?…]["'”’)]*$/.test(w) && !/^["'“(]*(mr|mrs|ms|dr|st|jr|sr)\.$/i.test(w);
    const pause = /[,;:—–]["'”’)]*$/.test(w) && !quoted;
    if ((stop && cur.length >= 3) || (pause && cur.length >= 3 && left - 1 >= 4) || cur.length >= max) { out.push(cur); cur = []; }
  });
  if (cur.length) out.push(cur);
  // Two words are over before anybody has seen anything.
  for (let i = 0; i < out.length && out.length > 1;) {
    if (out[i].length >= 3) { i++; continue; }
    const j = i ? i - 1 : 1, [a, b] = i < j ? [i, j] : [j, i];
    out.splice(a, 2, [...out[a], ...out[b]]);
  }
  return out.map((b) => b.join(' '));
}

/* ---------- what happens ---------- */

type Deed = [RegExp, Action, Emotion | null, Reaction?];
/** What the words say somebody does. The first one that fits counts. */
const DEEDS: Deed[] = [
  [/\b(chas(e|es|ed|ing)|hunt(s|ed|ing)?|run(s|ning)? after|ran after|follow(s|ed|ing)?)\b/i, 'chase', 'angry', 'scared'],
  [/\b(fell asleep|asleep|sle(ep|eps|pt|eping)|nap(ped|ping)?|snor(e|es|ed|ing)|went to bed|goes to bed|dream(s|ed|t|ing)?)\b/i, 'sleep', 'happy'],
  [/\b(w(oke|akes?|aking) up|sat up)\b/i, 'sit', 'shocked'],
  [/\b(dr(ive|ives|ove|iving)|rid(e|es|ing)|rode|cycled)\b/i, 'ride', 'happy'],
  [/\b(ran|run|runs|running|sprint(s|ed|ing)?|rush(es|ed|ing)?|hurr(y|ies|ied)|race[sd]?|racing|fled|flee(s|ing)?|escap(e|es|ed|ing)|dash(es|ed)?)\b/i, 'run', null],
  [/\b(walk(s|ed) away|left|leaves|leaving|storm(s|ed) (off|out)|disappear(s|ed)?|vanish(es|ed)?)\b/i, 'walkAway', null],
  [/\b(walk(s|ed|ing)?|went|goes|going|stroll(s|ed)?|wander(s|ed|ing)?|arriv(e|es|ed|ing)|came|comes|coming|enter(s|ed|ing)?|return(s|ed|ing)?|travel(s|led|ed|ling)?|march(es|ed)?|sneak(s|ed|ing)?|snuck|crept|climb(s|ed|ing)?|cross(es|ed)|explor(e|es|ed|ing)|search(es|ed|ing)?|head(s|ed) (to|home|for|back))\b/i, 'walk', null],
  [/\b(eat(s|ing)?|ate|bit|bites?|chew(s|ed|ing)?|swallow(s|ed)?|taste[sd]?|dr[aiu]nk(s|ing)?|sip(s|ped)?|devour(s|ed)?)\b/i, 'eat', 'love'],
  [/\b(threw|throw(s|ing)?|toss(es|ed)?|kick(s|ed|ing)?|hurl(s|ed)?)\b/i, 'throw', null, 'gasp'],
  [/\b(caught|catch(es|ing)?)\b/i, 'catch', 'happy'],
  [/\b(drop(s|ped|ping)?|spill(s|ed|t)?)\b/i, 'drop', 'shocked', 'gasp'],
  [/\b(g[ai]ve(s|n)?|giving|hand(s|ed|ing) (him|her|them|me|it|over|out)|offer(s|ed|ing)?|deliver(s|ed)?|(sold|sells?) )\b/i, 'give', 'happy', 'cheer'],
  [/\b(st[eo]le?(s|n)?|stealing|grab(s|bed|bing)?|t[ao]k(e|es|ing) (?!off|place|care)|took (?!off|place|care)|snatch(es|ed)?|rob(s|bed)?|pick(s|ed|ing) up)\b/i, 'take', 'cool', 'gasp'],
  [/\b(put(s|ting)? on|w(ore|ears?|earing)|dress(es|ed) (up|in|as))\b/i, 'wear', 'cool'],
  [/\b(open(s|ed|ing)?|unlock(s|ed)?)\b/i, 'open', 'shocked'],
  [/\b(hit(s|ting)?|punch(es|ed|ing)?|slap(s|ped)?|f(ought|ights?|ighting)|attack(s|ed|ing)?|beat(s|ing)?|smash(es|ed)?|destroy(s|ed)?|wreck(s|ed)?|crush(es|ed)?|br(eaks?|oke)|kill(s|ed)?|defeat(s|ed)?|pushe[sd]|push)\b/i, 'hit', 'angry', 'scared'],
  [/\b(hug(s|ged|ging)?|kiss(es|ed)?|embrace[sd]?|marr(y|ies|ied))\b/i, 'hug', 'love', 'cheer'],
  [/\b(laugh(s|ed|ing)?|giggle[sd]?|joked?)\b/i, 'laugh', 'happy'],
  [/\b(cr(y|ies|ied|ying)|w(ept|eeps?)|sob(s|bed|bing)?|tears|mourn(s|ed)?)\b/i, 'cry', 'sad'],
  [/\b(f[ae]ll(s|ing)? (?!asleep|in love)|trip(s|ped)|slip(s|ped)|faint(s|ed)?|collaps(e|es|ed)|tumble[sd]?|died|dies)\b|\bf[ae]ll\W*$/i, 'fall', 'embarrassed', 'gasp'],
  [/\b(fl(ew|ies|ying)|fly)\b/i, 'jump', 'happy'],
  [/\b(jump(s|ed|ing)?|leap(s|ed|t)?|hop(s|ped))\b/i, 'jump', 'happy'],
  [/\b(danc(e|es|ed|ing)|parti(ed|es))\b/i, 'dance', 'happy'],
  [/\b(w(on|ins?|inning)|celebrat(e|es|ed|ing)|cheer(s|ed|ing)?|clap(s|ped)?|saved|succeed(s|ed)?)\b/i, 'celebrate', 'happy', 'cheer'],
  [/\b(roar(s|ed|ing)?|growl(s|ed)?|howl(s|ed)?|bark(s|ed|ing)?)\b/i, 'roar', 'angry', 'scared'],
  [/\b(scream(s|ed|ing)?|gasp(s|ed)?|pani(c|cs|cked)|froze|terrified|scared|afraid|hid(es?|ing)?|trembl(e|es|ed|ing)|shak(es|ing)|shook)\b/i, 'scared', 'scared'],
  [/\b(point(s|ed|ing)?|show(s|ed|ing)?|look(s|ed|ing)?|saw|sees?|seeing|notic(e|es|ed)|star(es|ed|ing)|watch(es|ed|ing)?|spot(s|ted)|discover(s|ed)?|met|meets?)\b/i, 'point', 'shocked'],
  [/\b(wav(es|ed|ing)|greet(s|ed)?|welcom(es|ed))\b/i, 'wave', 'happy'],
  [/\b(wr(ite|ites|ote|iting)|sign(s|ed)|drew|draws?)\b/i, 'write', 'cool'],
  [/\b(th(ought|inks?|inking)|wonder(s|ed|ing)?|remember(s|ed)?|decid(e|es|ed)|plan(s|ned)|imagin(e|es|ed)|realiz(e|es|ed)|realis(e|es|ed)|knew|knows?)\b/i, 'think', 'cool'],
  [/\b(s(at|its?|itting)|rest(s|ed|ing))\b/i, 'sit', null],
  [/\b(stood|stands?|stopped|stops|wait(s|ed|ing)?|refus(e|es|ed)|guard(s|ed|ing))\b/i, 'armsCrossed', 'cool'],
  [/\b(forgot|forgets?|failed|fails?|ashamed|embarrassed|regret(s|ted)?|lost|loses?)\b/i, 'facepalm', 'sad'],
  [/\b(found|finds?)\b/i, 'hold', 'shocked'],
  [/\b(h[eo]ld(s|ing)?|carr(y|ies|ied|ying)|b(uys?|ought|rings?|rought)|got|gets|has|have|had|use[sd]?|keeps?|kept|need(s|ed)?|want(s|ed)?)\b/i, 'hold', null],
  [/\b(said|says?|ask(s|ed|ing)?|t(old|ells?|elling)|shout(s|ed|ing)?|yell(s|ed|ing)?|whisper(s|ed|ing)?|repl(ies|ied)|answer(s|ed)?|call(s|ed) (out|him|her|them|the)|sp(oke|eaks?|eaking)|talk(s|ed|ing)?|explain(s|ed)?|warn(s|ed)?|begg(ed|ing)|promise[sd]?|sang|sings?)\b/i, 'talk', null],
];
const DOES = new RegExp(DEEDS.map(([re]) => re.source).join('|'), 'i');
const VERB = new RegExp(`${DOES.source}|\\b(is|are|was|were|has|had|did|does|will|would|could|can|started|began|begins?|starts?|bec(ame|omes?)|turn(ed|s)|grew|grows|shrank|made|makes|liv(ed|es)|loved?|hated?|tried|tries|lik(ed|es)|felt|feels|\\w{3,}ed)\\b`, 'i');
const SAYS = /["“]|\b(said|says|asked|asks|shouted|shouts|yelled|yells|whispered|whispers|replied|replies|answered|told|tells|warned|begged|explained|screamed|sang|sings)\b/i;
const NOT = /\b(didn['’]?t|did not|never|couldn['’]?t|could not|wasn['’]?t|not|don['’]?t|doesn['’]?t|no longer|nobody|no one|without|refused to|forgot to|stopped)\b/i;

const FEELINGS: Array<[RegExp, Emotion]> = [
  [/\b(scared|afraid|terrified|fear|frightened|monster|nightmare|horror|creepy|danger(ous)?|haunted)\b/i, 'scared'], [/\b(suddenly|shock(ed|ing)?|surpris(e|ed|ing)|strange|weird|impossible|unbelievable|huge|giant|nobody knew|secret|vanished|disappeared|exploded)\b/i, 'shocked'],
  [/\b(angry|furious|mad|hated?|rage|yelled|shouted|revenge)\b/i, 'angry'], [/\b(sad|cried|lonely|alone|lost|died|poor|hurt|broken|tears|heartbroken|missed)\b/i, 'sad'], [/\b(embarrass(ed|ing)|awkward|ashamed|shy|late)\b/i, 'embarrassed'],
  [/\b(loved?|beautiful|crush|kiss(ed)?|hug(ged)?|delicious|heart)\b/i, 'love'], [/\b(rich|famous|proud|brave|strong|smart|boss|king|won|legend|clever|cool)\b/i, 'cool'], [/\b(happy|happily|smil(ed|es|ing)|laughed|fun|great|best|friends?|finally)\b/i, 'happy'],
];
const SKY_WORDS: Array<[RegExp, Sky]> = [
  [/\b(storm(y|s)?|thunder(storm)?|lightning|hurricane)\b/i, 'storm'], [/\b(rain(s|ed|ing|y)?|pouring|downpour)\b/i, 'rain'], [/\b(snow(s|ed|ing|y)?|blizzard|winter|christmas)\b/i, 'snow'],
  [/\b(sunset|dusk|evening|sunrise|dawn)\b/i, 'sunset'], [/\b(night|nights|midnight|tonight|moonlight|dark(ness)?)\b/i, 'night'], [/\b(morning|next day|noon|afternoon|sunny|daylight|the sun (came|rose|was)|every ?day|one day|stopped raining|years later|weeks? later|days later)\b/i, 'day'],
];
export function skyIn(text: string): Sky | null {
  if (/\b(all day and night|day and night|good night|nightmare)\b/i.test(text)) return null;
  return SKY_WORDS.find(([re]) => re.test(text))?.[1] ?? null;
}

/* ---------- where ---------- */

const WHERE: Array<[RegExp, Location]> = [
  [/\b(baker(y|ies)|restaurant|caf[eé]|kitchen of|pizzeria)\b/i, 'bakery'], [/\b(town ?hall|city hall|court|police station|government|parliament|palace of justice)\b/i, 'townHall'], [/\b(class(room)?|lesson|exam|office|laborator(y|ies)|library)\b/i, 'classroom'],
  [/\b(school ?yard|playground|school|recess|stadium)\b/i, 'schoolyard'], [/\b(park|forest|woods|jungle|garden|(?<!jina )lake|river|farm|mountains?|beach|island|field|desert|cave|grave ?yard)\b/i, 'park'], [/\b(market|stall|shops|supermarket|mall)\b/i, 'market'],
  [/\b(mansion|palace|castle|villa|kingdom|throne|rich (people|area|side|street))\b/i, 'richArea'], [/\b(home|bed(room)?|kitchen|living room|sofa|couch|w(oke|akes?) up|bathroom|asleep|inside (the|his|her|their|my) house)\b/i, 'home'], [/\b(house|neighbou?r(hood|s)?|fence|yard|village|roof)\b/i, 'suburb'],
  [/\b(town|city|streets?|road|shop|store|bank|traffic|hotel|hospital|outside)\b/i, 'town'],
];
const OUTSIDE: Partial<Record<Location, Location>> = { bakery: 'town', home: 'suburb', classroom: 'schoolyard' };
const INSIDE: Partial<Record<Location, Location>> = { town: 'bakery', market: 'bakery', suburb: 'home', richArea: 'home', schoolyard: 'classroom' };
/** Where a moment plays, and where the next one does. */
function whereIn(text: string, now: Location, travels: boolean): { here: Location; next: Location } {
  const hits = WHERE.flatMap(([re, place]) => { const m = text.match(re); return m ? [{ place, at: m.index! }] : []; }).sort((a, b) => b.at - a.at)
    // "Late for school" is said at home.
    .filter(({ at }) => !/\b(for|about|of|like|than|no|without)\s+(\w+\s+){0,1}$/i.test(text.slice(0, at)) || /^(bed|asleep|woke|wake)/i.test(text.slice(at)));
  const out = travels ? OUTSIDE[now] ?? now : now;
  if (/^\W*inside\b/i.test(text) && !hits.length) { const inn = INSIDE[now] ?? now; return { here: inn, next: inn }; }
  if (!hits.length) return { here: out, next: out };
  const { place, at } = hits[0], before = text.slice(0, at);
  if (/\b(out of|left|leaves|leaving|outside|behind|near|past|in front of|next to|away from|from|by)\s+(\w+\s+){0,2}$/i.test(before)) { const o = OUTSIDE[place] ?? place; return { here: o, next: o }; }
  if (travels && /\b(to|for|toward|towards|into)\s+(\w+\s+){0,2}$|\b(go|goes|going|went|run|ran|came|come|get|got) (back )?$/i.test(before) && !/\b(arrived|arrives|came|entered|reached|got to|back)\b/i.test(before)) return { here: out, next: place };
  return { here: place, next: place };
}

/* ---------- who ---------- */

type Sex = 'f' | 'm' | '';
interface Known { name: string; role: string; words: string[]; sex: Sex; creature: boolean; at: number; count: number }
const WOMEN = 'girl|woman|lady|queen|princess|mom|mother|mum|mama|sister|grandma|grandmother|granny|aunt|wife|witch|waitress|girlfriend|daughter|niece|actress|nun';
const MEN = 'boy|man|king|prince|dad|father|papa|brother|grandpa|grandfather|uncle|husband|wizard|boyfriend|son|nephew|guy|gentleman|waiter|monk';
const ANY = 'friend|teacher|doctor|nurse|police officer|policeman|policewoman|officer|cop|detective|neighbor|neighbour|boss|manager|baker|thief|robber|burglar|stranger|farmer|driver|chef|cook|coach|mayor|president|judge|soldier|knight|pirate|astronaut|scientist|baby|kid|child|clown|student|classmate|bully|principal|customer|seller|shopkeeper|millionaire|billionaire|beggar|homeless man|hunter|fisherman|singer|dancer|actor|artist|lawyer|pilot|captain|servant|guard|villain|hero|superhero|ninja|landlord|tourist|merchant|owner|pastor|priest';
const ROLE = new RegExp(`\\b(${ANY}|${WOMEN}|${MEN})\\b`, 'gi');
const SAME: Array<Set<string>> = [['mom', 'mother', 'mum', 'mama'], ['dad', 'father', 'papa'], ['grandma', 'grandmother', 'granny'], ['grandpa', 'grandfather'], ['neighbor', 'neighbour'], ['police officer', 'policeman', 'policewoman', 'officer', 'cop', 'police'], ['thief', 'robber', 'burglar'], ['kid', 'child'], ['chef', 'cook']].map((x) => new Set(x));
const twins = (w: string) => [...(SAME.find((s) => s.has(w)) ?? [w])];
const sexOf = (role: string): Sex => (new RegExp(`\\b(${WOMEN}|policewoman)\\b`, 'i').test(role) ? 'f' : new RegExp(`\\b(${MEN}|policeman|fisherman)\\b`, 'i').test(role) ? 'm' : '');
/** Capital letters that are no names. */
const NO_NAME = new Set(('i a an the this that these those he she it they we you his her its their our my your him them me us who what when where why how which whose if then than and or but so because while until after before once one two three four five six seven eight nine ten first last next later soon now today tomorrow yesterday tonight suddenly finally inside outside everyone everybody someone somebody nobody nothing everything all some many most every each no not yes oh wow hey hello please there here just even only also still never always maybe instead meanwhile eventually luckily unfortunately in on at to from for of by with without about into over under behind near as like did do does is are was were be been has have had can could will would should let imagine '
  + 'monday tuesday wednesday thursday friday saturday sunday january february march april may june july august september october november december christmas easter halloween god earth moon sun africa asia europe america kenya nairobi london paris english french swahili chinese internet tiktok youtube google part chapter scene day year mr mrs ms miss dr st king queen prince princess captain old young little big poor rich dear people scientists doctors experts').split(' '));
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const strip = (t: string) => t.replace(/["“][^"“”]*["”]/g, (q) => ' '.repeat(q.length));

function peopleOf(text: string): Known[] {
  const plain = strip(text), found = new Map<string, Known>();
  const add = (name: string, role: string, words: string[], at: number, creature = false) => {
    const key = name.toLowerCase(), old = found.get(key);
    if (old) { old.count++; old.at = Math.min(old.at, at); for (const w of words) if (!old.words.includes(w)) old.words.push(w); if (role && !old.role) { old.role = role; old.sex ||= sexOf(role); } return old; }
    const k: Known = { name, role, words, sex: sexOf(role || name), creature: creature || !!creatureIn(role || name), at, count: 1 };
    found.set(key, k);
    return k;
  };
  // Names.
  for (const m of text.matchAll(/(?<![\p{L}'’])(\p{Lu}\p{Ll}+)(?![\p{L}])/gu)) {
    const w = m[1], at = m.index, before = text.slice(0, at).trimEnd(), after = text.slice(at + w.length), low = w.toLowerCase();
    const title = before.match(/\b(Mr|Mrs|Ms|Miss|Dr|King|Queen|Prince|Princess|Captain|Uncle|Aunt|Grandma|Grandpa|Old|Little)\.?$/)?.[1];
    const role = before.match(new RegExp(`\\b(${ANY}|${WOMEN}|${MEN}|dog|cat|dragon|robot|monster|ghost|puppy|kitten|wolf|fox|lion|spider|alien)(?:,)? (?:was |is )?(?:named|called)$`, 'i'))?.[1]
      ?? before.match(new RegExp(`\\b(?:my|his|her|their|the|our) (?:\\w+ )?(${ANY}|${WOMEN}|${MEN}|dog|cat|robot|dragon)$`, 'i'))?.[1] ?? after.match(new RegExp(`^, (?:a|an|the|my|his|her) (?:\\w+ ){0,2}?(${ANY}|${WOMEN}|${MEN}|dog|cat|robot|dragon)\\b`, 'i'))?.[1];
    if (NO_NAME.has(low)) continue;
    if (!title && !role && (new RegExp(`\\b${low}\\b`).test(text) || creatureIn(w) || new RegExp(`^(${ANY}|${WOMEN}|${MEN})$`, 'i').test(w))) continue;
    const starts = !before || /[.!?…:"“”]$/.test(before);
    // "In Paris" is a place. A word that begins a sentence needs a verb after it to be somebody.
    if (!title && !role && !found.has(low) && (/\b(in|at|from|near|of|on)$/i.test(before) || (starts && (/^ (are|were|have|say|use|need|can|do|don['’]t|live|make|get|eat|love)\b/i.test(after) || !new RegExp(`^(?:['’]s\\b|,? (?:and|${VERB.source}))`, 'i').test(after))))) continue;
    if (/^\s+\p{Lu}\p{Ll}+/u.test(after) && /^(united|new|south|north|east|west|black|blue)$/i.test(w)) continue;
    const name = title && !/^(old|little)$/i.test(title) ? `${title} ${w}` : w;
    const same = [...found.values()].find((k) => k.words.includes(low));
    if (same) { same.count++; if (role && !same.role) same.role = role; continue; }
    add(name, role ?? title ?? '', role ? [low, ...twins(role.toLowerCase())] : [low], at);
  }
  // "The old woman", "a dragon": people without a name.
  const taken = () => new Set([...found.values()].flatMap((k) => k.words));
  for (const m of plain.matchAll(ROLE)) {
    const w = m[1].toLowerCase(), named = taken();
    if (/\bpolice\b/.test(w) || !twins(w).some((x) => named.has(x))) add(w[0].toUpperCase() + w.slice(1), w, twins(w), m.index);
    else { const k = [...found.values()].find((q) => twins(w).some((x) => q.words.includes(x)))!; k.count++; }
  }
  if (/\bpolice\b/i.test(plain) && !taken().has('police')) add('Officer', 'police officer', twins('police'), plain.search(/\bpolice\b/i));
  for (const m of plain.matchAll(/\b\p{L}[\p{L}-]*\b/gu)) {
    const kind = creatureIn(m[0]);
    if (!kind) continue;
    const w = m[0].toLowerCase().replace(/(?<=[^s])s$/, ''), k = [...found.values()].find((q) => q.creature && (q.words.includes(w) || creatureIn(q.role || q.name) === kind));
    if (k) { k.count++; if (!k.words.includes(w)) k.words.push(w); } else add(w[0].toUpperCase() + w.slice(1), kind, [w], m.index, true);
  }
  const list = [...found.values()].sort((a, b) => a.at - b.at);
  // Whoever is called "she" and has no role is a woman.
  for (const k of list) if (!k.sex && !k.creature) {
    const m = plain.slice(k.at).match(/^.{0,160}?\b(she|her|he|his|him)\b/is)?.[1]?.toLowerCase();
    if (m) k.sex = m[0] === 's' || m === 'her' ? 'f' : 'm';
  }
  return list;
}
const FACES: Array<Record<string, string>> = [
  { shirtColor: '#e8433f', pantsColor: '#24346b', hairColor: '#2a1c16', skin: '#a9714b' }, { shirtColor: '#2fa856', pantsColor: '#5b4636', hairColor: '#7a4320', skin: '#ffd0a1' }, { shirtColor: '#f3b01c', pantsColor: '#3b3f55', hairColor: '#17171c', skin: '#7b4a30' },
  { shirtColor: '#8b5bd6', pantsColor: '#24346b', hairColor: '#c9532a', skin: '#f6c39a' }, { shirtColor: '#2bb5a8', pantsColor: '#5b4636', hairColor: '#f0b428', skin: '#e8ae7c' }, { shirtColor: '#ef5fa0', pantsColor: '#3b3f55', hairColor: '#2a1c16', skin: '#a9714b' },
];
const OLD = /\b(old|grandma|grandmother|granny|grandpa|grandfather|elderly)\b/i;
function personOf(k: Known, i: number, old: boolean): Person {
  const { creatureType, ...first } = HERO;
  const look = k.creature ? {} : i ? { ...FACES[(i - 1) % FACES.length], hairStyle: k.sex === 'f' ? (i % 2 ? 'long' : 'bun') : ['short', 'curly', 'flat', 'spiky'][i % 4], decal: k.sex === 'f' ? 'heart' : 'plain', accessory: 'none' } : { ...first, ...(k.sex === 'f' ? { hairStyle: 'long', shirtColor: '#ef5fa0', decal: 'heart' } : {}) };
  if (/\b(king|queen|prince|princess)\b/i.test(k.role)) Object.assign(look, { shirtColor: '#8b5bd6' });
  if (/\b(police|officer|cop)\b/i.test(k.role)) Object.assign(look, { shirtColor: '#24346b', pantsColor: '#17171c', accessory: 'cap' });
  if (/\b(thief|robber|burglar)\b/i.test(k.role)) Object.assign(look, { shirtColor: '#17171c', pantsColor: '#17171c', decal: 'hoodie' });
  if (/\b(doctor|nurse|scientist|chef|baker)\b/i.test(k.role)) Object.assign(look, { shirtColor: '#f0f0ee' });
  return { ...personFrom(k.name, k.role, '', undefined, { ...look, ...(old ? { hairColor: '#f2f2f2', accessory: 'glasses' } : {}) }, i), role: k.role };
}

/* ---------- the rule ---------- */

const CHANGES: Array<[RegExp, Effect]> = [
  [/\bnoses? (\w+ )?(gr[eo]ws?|got (longer|bigger)|gets (longer|bigger))/i, 'nose'], [/\bheads? (\w+ )?(gr[eo]ws?|got bigger|gets bigger|swelled)/i, 'bighead'], [/\bhair (\w+ )?(gr[eo]ws?|got longer)/i, 'hair'], [/\b(float(s|ed)|lifted off the ground|r[io]se into the air)\b/i, 'float'],
  [/\b(turn(s|ed)|bec(ame|omes)|went) (\w+ )?green\b/i, 'green'], [/\b(turn(s|ed) (in)?to ice|fro(ze|zen) solid|was frozen)\b/i, 'freeze'], [/\b(glow(s|ed)|began to glow|started (to glow|glowing))\b/i, 'glow'], [/\b(shr[aiu]nk(s|en)?|(got|gets|became) (smaller|tiny)|as small as)\b/i, 'tiny'],
  [/\b(gr[eo]ws? (\w+ )?(bigger|taller|huge|giant|into a giant)|(became|becomes|turned into) a giant|(got|gets) (bigger|taller|huge))\b/i, 'giant'],
];

/* ---------- the story ---------- */

const FALLBACK: Known = { name: 'Leo', role: '', words: [], sex: 'm', creature: false, at: 0, count: 0 };
/** What the AI director noted down for one moment. Whatever is missing or wrong is worked out here. */
export interface Note { who?: string; does?: Action; to?: string; thing?: Prop; place?: Location; feels?: Emotion; sky?: Sky; picture?: string }

export function tell(script: string, options: { people?: Person[]; notes?: Map<number, Note>; count?: Play['counter'] } = {}): Play {
  const beats = moments(script), all = beats.join(' '), plain = strip(all);
  const me = /\b(I|I['’](m|d|ll|ve)|my|me|myself)\b/.test(plain);
  let known = peopleOf(all);
  if (options.people?.length) {
    // The director's cast, with everything the text calls them.
    known = options.people.map((p, i) => { const k = known.find((q) => q.name === p.name || q.words.some((w) => p.name.toLowerCase().split(' ').includes(w) || p.role.toLowerCase().split(/\W+/).includes(w))); return { name: p.name, role: p.role, words: [...new Set([...p.name.toLowerCase().split(' ').filter((w) => w.length > 2 && !/^(the|old|big|little|mrs?|ms|dr)$/.test(w)), ...(k?.words ?? [])])], sex: k?.sex || sexOf(p.role), creature: p.look.creatureType !== 'human', at: k?.at ?? i, count: k?.count ?? 1 }; });
  } else {
    if (known.length > 7) { const top = new Set([...known].sort((a, b) => b.count - a.count).slice(0, 7)); known = known.filter((k) => top.has(k)); }
    if (me) known.unshift({ ...FALLBACK, name: 'Me' });
    else { const lead = known.filter((k) => !k.creature).sort((a, b) => b.count + (b.at < 60 ? 1 : 0) - a.count - (a.at < 60 ? 1 : 0))[0]; known = lead ? [lead, ...known.filter((k) => k !== lead)] : [FALLBACK, ...known]; }
  }
  const people = options.people?.length ? options.people : known.map((k, i) => personOf(k, i, OLD.test(k.role) || k.words.some((w) => new RegExp(`\\b(old|elderly) ${esc(w)}\\b`, 'i').test(all))));
  const hero = known[0];

  /** Everybody a text talks about, in order. */
  let last: Known | null = null, lastF: Known | null = null, lastM: Known | null = null, lastIt: Known | null = null;
  const mentions = (text: string): Array<{ k: Known; at: number }> => {
    const t = strip(text), hits: Array<{ k: Known; at: number }> = [];
    for (const k of known) for (const w of k.words) for (const m of t.matchAll(new RegExp(`\\b${esc(w)}\\b(?!['’]s)`, 'gi'))) {
      // "It wanted a friend" is about no friend we know.
      if (w !== k.name.toLowerCase() && !k.creature && /\b(a|an|any|another)\s+(\w+\s+)?$/i.test(t.slice(0, m.index)) && !/^\W+(named|called)\b/i.test(t.slice(m.index + w.length)) && last) continue;
      hits.push({ k, at: m.index });
    }
    if (me && hero.name === 'Me') for (const m of t.matchAll(/\b(I|me)\b/g)) hits.push({ k: hero, at: m.index });
    // "We" is the main character and whoever came up last.
    for (const m of t.matchAll(/\b(we|us)\b/gi)) { hits.push({ k: hero, at: m.index }); if (last && last !== hero) hits.push({ k: last, at: m.index + 1 }); }
    for (const m of t.matchAll(/\b(he|him|she|her|it|you)\b(?= ?(\w+)?)/gi)) {
      const w = m[1].toLowerCase();
      // "Her bike" is a thing of hers, not somebody.
      if (w === 'her' && m[2] && !JOIN.test(m[2]) && !/^(a|an|the|to|with|in|on|at|away|back|down|up|through|into|out|from)$/i.test(m[2])) continue;
      const k: Known | null = w === 'you' ? (me ? null : hero) : w === 'it' ? (/^(started|began|rained|snowed|was (raining|snowing|dark|night|cold|hot|late|time|a|the|so))/i.test(t.slice(m.index + 3)) ? null : lastIt) : w[0] === 's' || w === 'her' ? lastF ?? known.find((q) => q.sex === 'f') ?? null : lastM ?? known.find((q) => q.sex === 'm') ?? null;
      const earlier = hits.filter((h) => h.at < m.index && !h.k.creature && (w === 'she' || w === 'her' ? h.k.sex !== 'm' : h.k.sex !== 'f')).sort((a, b) => b.at - a.at)[0];
      const who = (w === 'he' || w === 'she') && earlier ? earlier.k : k;
      if (who) hits.push({ k: who, at: m.index });
    }
    return hits.sort((a, b) => a.at - b.at).filter((h, i, l) => !i || h.k !== l[i - 1].k || h.at - l[i - 1].at > 12);
  };

  const effect = CHANGES.find(([re]) => beats.some((b) => re.test(b)))?.[1] ?? 'none';
  const strikes = CHANGES.find(([, e]) => e === effect)?.[0];
  let place: Location = 'town', sky: Sky = 'day';
  /** What was named lately, the last one first. */
  const recent: RealProp[] = [];
  const lines = beats.map((text, i): Line => {
    const note = options.notes?.get(i) ?? {}, there = mentions(text), said = thingsIn(text), t = strip(text);
    const first = deedIn(t), at = first?.at ?? t.match(VERB)?.index ?? 0;
    const before = there.filter((h) => h.at < at), after = there.filter((h) => h.at >= at);
    const passive = /\b(was|were|is|are|got|been) (\w+(ed|en)|caught|hit|taken|given|found|bit) by\b/i.exec(t);
    // "Suddenly the door opened": nobody we know does that, somebody only sees it.
    const opening = t.trim().split(' ').find((w) => !JOIN.test(w)) ?? '', goesOn = VERB.test(opening) || /^(just|even|still|also|never|slowly|quickly)$/i.test(opening) || /ly$/i.test(opening);
    let doer = before.at(-1)?.k ?? null, other: Known | null = null;
    if (before.length > 1 && /\b(and|with)\b/i.test(t.slice(before[0].at, before.at(-1)!.at))) { doer = before[0].k; other = before.at(-1)!.k; }
    if (/^(\W*(and|but|so|then|that night|later|now)\b)*\W*we\b/i.test(t) && doer !== hero) { other = doer; doer = hero; }
    let seen = false;
    if (!doer) {
      if (!goesOn && after.length && /^\W*(there|here|suddenly|then|inside|outside|one|once|in|on|at|behind|next)\b/i.test(t)) doer = after.shift()!.k;
      else if (goesOn) doer = last;
      else { seen = true; doer = after.shift()?.k ?? hero; }
    }
    doer ??= hero;
    other ??= after.find((h) => h.k !== doer)?.k ?? null;
    if (passive && other) [doer, other] = [other, doer];

    const noted = note.who && known[people.indexOf(personIn({ people }, note.who)!)];
    if (noted) { if (other === noted) other = null; doer = noted; seen = false; }
    const met = note.to && known[people.indexOf(personIn({ people }, note.to)!)];
    if (met && met !== doer) other = met;

    const speaks = SAYS.test(text), asks = /^\W*(follow|like|subscribe|comment|share)\b/i.test(t), hot = first && !seen && !asks ? first.deed : undefined;
    // "Everybody laughed at me" is about me.
    const mocked = seen && !!first && ['laugh', 'point'].includes(first.deed[1]) && /\bat (me|him|her)\b/i.test(t);
    if (hot?.[1] === 'take' && !other && me && doer !== hero && /\bmy\b/.test(t)) other = hero;
    let action: Action = note.does ?? hot?.[1] ?? (mocked ? 'facepalm' : asks ? 'wave' : null) ?? (seen ? (/\b(explo|crash|suddenly|fell|broke|burn|attack)/i.test(t) ? 'scared' : 'point') : 'talk');
    let emotion: Emotion = note.feels ?? (mocked ? 'embarrassed' : null) ?? FEELINGS.find(([re]) => re.test(t))?.[1] ?? hot?.[2] ?? (/!["”]?$/.test(text) ? 'shocked' : 'happy');
    if (action === 'scared' && emotion === 'happy') emotion = 'scared';

    // The thing in their hands. "He ate it" is about the last one.
    let prop = (said[0] ?? note.thing ?? 'none') as Prop;
    if (note.thing && note.thing !== 'none' && said.includes(note.thing)) prop = note.thing;
    if (prop === 'none' && ['eat', 'throw', 'drop', 'give', 'take', 'open', 'wear', 'catch'].includes(action) && /\b(it|them|this|that)\b/i.test(t)) prop = recent.find((k) => canDo(action, k)) ?? 'none';
    if (action === 'ride') prop = said.find((k) => THINGS[k].kind === 'ride') ?? (note.thing && note.thing !== 'none' && THINGS[note.thing].kind === 'ride' ? note.thing : /\b(dr(ive|ives|ove|iving))\b/i.test(t) ? 'car' : 'bike');
    if (/\b(asleep|sle(ep|pt|eps)|bed|woke|wakes?)\b/i.test(t) && !doer.creature && prop === 'none' && ['sleep', 'sit'].includes(action)) prop = 'bed';
    if (action === 'jump' && prop !== 'none' && THINGS[prop].kind === 'ride' && /\b(on|onto|in|into)\b/i.test(t)) action = 'ride';
    if (action === 'eat' && prop === 'none') { action = 'hold'; }
    if (['give', 'take', 'throw', 'drop', 'open', 'wear', 'catch', 'hold'].includes(action) && prop === 'none') action = action === 'give' ? 'wave' : action === 'throw' ? 'hit' : action === 'drop' ? 'scared' : action === 'hold' ? 'talk' : 'point';
    if (doer.creature && ['point', 'armsCrossed', 'think', 'wave', 'facepalm', 'write', 'talk'].includes(action)) action = speaks ? 'talk' : 'idle';
    if (prop !== 'none' && THINGS[prop].kind !== 'ride') recent.unshift(prop);

    const travels = ['ride', 'run', 'chase', 'walk', 'walkAway'].includes(action);
    const { here, next } = whereIn(t, place, action === 'ride' || action === 'chase' || (travels && /\b(out|outside|left|leaves|away)\b/i.test(t)));
    const scene = note.place ?? here;
    place = note.place && note.place !== here ? note.place : next;
    sky = note.sky ?? skyIn(t) ?? sky;

    const owner = t.match(/\b(my|his|her|its|(\w+)['’]s) (?:\w+ )?(?:nose|head|hair)\b/i), own = owner?.[1].toLowerCase();
    // "His nose grew": the one it belongs to.
    const whose = !own ? null : own === 'my' ? hero : own === 'his' ? lastM ?? doer : own === 'her' ? lastF ?? doer : own === 'its' ? lastIt ?? doer : known.find((k) => k.words.includes(owner![2]?.toLowerCase())) ?? doer;
    const struck = strikes?.test(text) ? whose ?? (other && !before.length ? other : doer) : null;
    if (struck && struck !== doer && !hot) { doer = struck; if (other === doer) other = null; action = 'scared'; if (emotion === 'happy') emotion = 'shocked'; }
    const line = tuneLine({
      speaker: NARRATOR, line: text, action, emotion, to: doer.name, react: mocked ? 'laugh' : hot?.[3] ?? (emotion === 'shocked' ? 'gasp' : emotion === 'scared' ? 'scared' : 'none'), prop, location: scene,
      shot: speaks ? 'closeup' : other ? 'twoShot' : travels ? 'tracking' : 'medium', part: i === 0 ? 'hook' : i >= beats.length - 2 ? 'cliffhanger' : 'problem', rule: struck?.name ?? '', delta: spokenDelta(text),
    });
    // tuneLine knows about people who talk. Here the narrator tells, so what was worked out stands.
    if (line.action !== action && !(line.prop !== 'none' && canDo(line.action, line.prop) && ['hold', 'talk', 'point'].includes(action))) line.action = canDo(action, line.prop) ? action : line.action;
    Object.assign(line, { emotion, location: scene, sky, with: other?.name ?? '', says: speaks });
    if (note.picture) line.picture = note.picture;

    last = doer;
    for (const k of [...there.map((h) => h.k), ...(other ? [other] : []), doer]) { if (k.creature) lastIt = k; else if (me && k === hero) continue; else if (k.sex === 'f') lastF = k; else lastM = k; }
    return line;
  });

  const counts = lines.some((l) => l.delta);
  const start = counts ? digitsFromWords(beats.slice(0, lines.findIndex((l) => l.delta)).join(' ')).match(/\d[\d,]*/)?.[0].replace(/,/g, '') : undefined;
  return { lines, people, effect, ending: '', told: true, counter: options.count ?? (counts ? { label: '', icon: /\$|dollar|money|cash/i.test(all) ? '$' : '', value: Number(start ?? 0) } : undefined) };
}

/* ---------- the AI director ---------- */

/** What the director is asked, for a script already cut into moments. */
export const TELL_PROMPT = `You direct a cartoon in a blocky toy town. A narrator reads a story, and the picture must SHOW what is being said at that moment: who does it, what they do, to whom, with which thing, where. You get the story cut into numbered moments. It may be in any language.

Reply in plain text only, exactly like this.
First the cast, the main character first, 1 to 7 of them. Use the names of the story. If the narrator says "I", that person is called Me.
CAST|name|who they are, with age and sex|human or ${'monster, dragon, ghost, slime, spider, robot, dog, cat'}
Only if the story counts something people have (money, points, height):
COUNT|unit|symbol|amount at the start
Then exactly one row for every moment, in order:
number|who does it|action|to or with whom|thing|place|feeling|sky|picture

- who, whom: a name from the cast, always the one the words are about, never just the main character. whom may be "-".
- action, what the body does: ${ACTIONS.filter((a) => !['mew', 'handPaper', 'standUp', 'stomp', 'fly', 'hop', 'nod'].includes(a)).join(', ')}. Use what the words say. "talk" only when somebody speaks.
- thing: the one thing of this list that belongs in the picture, else "-": ${PROPS.filter((p) => p !== 'none').join(', ')}. If they still have it from before, name it again.
- place: ${LOCATIONS.join(', ')}. Take the closest. Stay until the story moves.
- feeling: ${EMOTIONS.join(', ')}.
- sky: ${SKIES.join(', ')}. It stays until the story changes it.
- picture: if the moment names a thing, an animal or an idea that is not in the list of things, one emoji for it, else "-".

Example. Moments: 1. A girl named Ada found a golden key. 2. That night she gave it to a hungry dragon, 3. and they flew over the volcano.
CAST|Ada|young girl|human
CAST|Dragon|hungry dragon|dragon
1|Ada|hold|-|key|town|shocked|day|-
2|Ada|give|Dragon|key|town|happy|night|-
3|Dragon|jump|Ada|-|park|happy|night|🌋`;

/** Reads the director's rows. Null if too few of them are usable. */
export function readNotes(reply: string, count: number): { people: Person[]; notes: Map<number, Note>; count?: Play['counter'] } | null {
  const pick = <T extends string>(v: string | undefined, list: readonly T[]): T | undefined => { const s = (v ?? '').toLowerCase().replace(/[^a-z]/g, ''); return list.find((x) => x.toLowerCase() === s); };
  const people: Person[] = [], notes = new Map<number, Note>();
  let counter: Play['counter'];
  for (const row of reply.split('\n')) {
    const c = row.replace(/^[\s*>|-]+/, '').split('|').map((x) => x.trim());
    if (/^cast$/i.test(c[0]) && c[1] && people.length < 7) {
      const name = c[1].replace(/[^\p{L}\p{N} .'’-]/gu, '').slice(0, 24).trim(), role = (c[2] ?? '').slice(0, 60);
      if (!name || people.some((p) => p.name.toLowerCase() === name.toLowerCase())) continue;
      const kind = (c[3] ?? '').toLowerCase(), creature = /human|person/.test(kind) ? null : creatureIn(kind) ?? creatureIn(role);
      const sex = /\b(she|female|girl|woman|lady|mother|grandma|queen|princess)\b/i.test(role) ? 'f' : sexOf(role);
      const k: Known = { name, role: creature ?? role, words: [], sex, creature: !!creature, at: 0, count: 0 };
      people.push({ ...personOf(k, people.length, OLD.test(`${name} ${role}`)), role });
      if (!creature) people.at(-1)!.look.creatureType = 'human';
    } else if (/^count$/i.test(c[0]) && Number.isFinite(Number((c[3] ?? '').replace(/[,\s$€£]/g, '')))) {
      const none = (v = '') => (/^(-|none)?$/i.test(v) ? '' : v);
      counter = { label: none(c[1]).slice(0, 14), icon: [...none(c[2])].slice(0, 3).join(''), value: Math.round(Number(c[3].replace(/[,\s$€£]/g, ''))) };
    } else if (/^\d+\.?$/.test(c[0]) && c.length >= 6) {
      const n = parseInt(c[0], 10) - 1;
      if (n < 0 || n >= count || notes.has(n)) continue;
      const picture = emojiIn(c[8] ?? '');
      notes.set(n, { who: c[1], does: pick(c[2], ACTIONS), to: c[3] === '-' ? undefined : c[3], thing: pick(c[4], PROPS), place: pick(c[5], LOCATIONS), feels: pick(c[6], EMOTIONS), sky: pick(c[7], SKIES), ...(picture ? { picture } : {}) });
    }
  }
  return people.length && notes.size >= count * 0.6 ? { people, notes, count: counter } : null;
}
