import { THINGS, thingsIn } from './things';

/**
 * Finds words a camera cannot film. A noun must be a thing from our list, a
 * place we have built, a person, a part of a body, or a plain everyday word.
 */
const set = (s: string) => new Set(s.split(/\s+/).filter(Boolean));

/** Sounds deep, shows nothing. */
export const ABSTRACT = set(`honesty dishonesty guilt chaos mayhem destiny fate soul souls mercy justice essence wisdom sorrow despair freedom eternity infinity reality existence shame pride courage doubt doubts logic gravity
  regret regrets confidence dignity integrity karma innocence jealousy envy anxiety nervousness sadness happiness loneliness bravery greed vanity humility morality conscience temptation betrayal redemption consequence consequences
  consequences ambition passion wonder whimsy melancholy nostalgia harmony void abyss universe cosmos symphony whisper whispers echo echoes shiver shivers glimmer glitter destiny algorithm equation fraction percentage dimension vibe-check
  awkwardness embarrassment confusion panic tension suspense madness insanity misery fury rage wrath dread terror bliss serenity tranquility solitude existence metaphor irony paradox ego aura-debt`);
/** Things people often write about that we cannot show. */
const UNSHOWABLE = set(`crumb crumbs dust dirt sprinkles sandwich sandwiches toaster car cars bus buses truck van train plane airplane boat ship rocket spaceship helicopter motorcycle skateboard scooter taxi ambulance rope ladder hammer shovel broom mop bucket sword shield gun knife fork
  spoon plate bowl soup pasta noodles rice bread butter cheese milk coffee tea sugar salt jam jelly honey chocolate donut donuts muffin muffins pancake pancakes sausage hotdog taco sushi salad carrot carrots potato potatoes tomato onion cabbage pumpkin watermelon grapes orange oranges lemon strawberry
  chair chairs table tables bed beds pillow blanket lamp lamps candle candles window windows roof wall walls stairs wheel wheels register counter shelf shelves frosting icing chain chains steel metal wood brick bricks glue thunder cart carts pocket pockets lipstick makeup perfume mop vacuum tray trays stage curtain ceiling elevator fridge oven stove sink toilet shower bathtub soap towel toothbrush television tv computer laptop keyboard radio speaker speakers loudspeaker loudspeakers printer robot-arm
  dog dogs cat cats bird birds pigeon pigeons duck ducks chicken chickens cow cows horse horses pig pigs fish shark whale mouse mice rat rats snake frog bee bees spider spiders butterfly rabbit bunny squirrel goat sheep lion tiger elephant monkey
  fountain pond lake river ocean sea beach mountain volcano island forest jungle desert cave castle tower bridge church hospital library museum zoo circus farm factory airport station restaurant cafe cinema pool statue flag flags rainbow lightning storm rain snow snowman fire smoke explosion moon star stars planet
  shoe shoes sock socks shirt shirts jacket coat dress pants glove gloves scarf belt ring rings necklace watch wallet purse suitcase basket jar can cans cup cups mug glass glasses straw spoonful menu menus ticket tickets map stamp stamps button buttons lever machine machines engine battery wire cable magnet
  drum drums guitar piano violin trumpet flute song-sheet paint brush crayon scissors glue tape stapler ruler calculator telescope microscope magnifier doll dolls teddy puppet kite yo-yo slide swing trampoline net bat racket skates ski tent campfire
  wig mustache beard mask masks costume cape wand broomstick cauldron skeleton skull bone bones treasure chest diamond diamonds gold silver jewels statue painting paintings portrait curtain curtains carpet rug vase pot pots pan leaf leaves grass rock rocks stone stones stick sticks sand mud puddle`);
/** Everyday words that need no picture of their own. */
const PLAIN = set(`outside inside downstairs upstairs behind inch butt bum tail cousin tourist guard reporter floor drama breath slice slices bill bills hairdo hairstyle diet day days today tonight tomorrow yesterday morning evening night noon lunch dinner breakfast week weeks month year years minute minutes second seconds hour hours time times moment birthday monday tuesday wednesday thursday friday saturday sunday
  thing things way word words line question questions answer answers secret secrets lie lies liar truth joke jokes name names idea ideas plan plans rule rules problem problems trick tricks part parts job turn deal game games fun friend friends people person everyone kid kids boy girl boys girls man men woman women guy guys
  mom mum dad mama papa grandma granny grandpa brother sister son daughter family neighbor neighbour neighbors teacher baker chef mayor boss king queen princess prince hero winner loser baby grandson granddaughter grandmother student class town city world place size color colour help trouble fault luck piece pieces bite bites voice breath step steps sound noise
  song dance smile laugh laughs look face faces head heads hair eye eyes mouth hand hands arm arms finger fingers leg legs foot feet body back stomach belly tooth teeth skin chin cheek cheeks jaw shoulder shoulders side top bottom front end start beginning
  one ones two three four five six seven eight nine ten hundred thousand million lot lots bit half number numbers rest next last first best worst most same other others another own reason chance choice price prize money power magic spell curse wish wishes monster monsters shadow ghost
  snack snacks food foods lesson lessons story proof news message video fan fans boss bestie bro dude sir lady stranger crowd team side thief owner customer customers seller fight race party mistake mistakes accident surprise goal point points score level dream dreams nap sleep walk run jump test quiz exam report grade a+ f nose noses inch inches feet meter meters size sizes
  cheater hug high-five fist work school home house street corner room life lives sense matter kind sort type everything something anything nothing heart love hate crush brain mind thought thoughts feeling feelings mood smell taste order orders whole entire air sky ground earth clue evidence promise promises bet dare dollar cent cents way while yes no please thanks`);
/** Words that end a name for a thing. */
const STOPS = set(`is are was were be been being am has have had do does did will would can could should must may might shall won't can't don't doesn't didn't isn't aren't wasn't weren't
  and or but so then because if when while where who what why how that than as of in on at to from with without for by into onto over under above behind near past through after before until about around off out up down away back again too now here there just still even only never always really very
  i you he she it we they me him us them my your his her its our their this these those a an the not
  know knows knew see sees saw look looks looked want wants wanted get gets got go goes went come comes came say says said tell tells told think thinks thought feel feels felt grow grows grew make makes made take takes took give gives gave keep keeps kept eat eats ate need needs needed like likes liked love loves loved hate hates
  stop stops stopped start starts started run runs ran turn turns turned move moves moved find finds found fall falls fell hit hits hurt hurts hurts smell smells smelled taste tastes tasted works worked happens happened lies lied hides hid let lets talk talks talked ask asks asked explode exploded explodes disappear disappeared disappears wins won lost loses break breaks broke belong belongs open opens opened`);
const LOOKS = set(`big bigger biggest small smaller smallest tiny huge giant new old young good better great bad worse nice cool free real fake whole full empty last first next only same other little long longer longest short shorter tall taller hot cold fresh stolen lost secret favorite favourite special magic golden pink red blue green yellow purple black white brown
  all both best worst own more most less few many some any every each crazy weird funny stupid dumb silly smart scary scared happy sad angry mad hungry sleepy lazy loud quiet fast slow easy hard poor rich pretty ugly dirty clean broken perfect normal strange wrong right very really super so too birthday entire total single double extra second third final missing`);

const single = (w: string) => (/ies$/.test(w) ? `${w.slice(0, -3)}y` : /(ch|sh|x|ss)es$/.test(w) ? w.slice(0, -2) : /[^s]s$/.test(w) ? w.slice(0, -1) : w);
const inSet = (s: Set<string>, w: string) => s.has(w) || s.has(single(w));
const tokens = (t: string) => t.toLowerCase().replace(/[’]/g, "'").match(/[a-z][a-z'+-]*|[.,!?;:…"“”]|\d+/g) ?? [];

export interface Unseen { word: string; why: 'abstract' | 'missing' | 'poetry' }

/** Nouns in a line that would not be in the picture. `people` are the names and roles of the cast. */
export function unseenIn(text: string, people: string[], effect = 'none'): Unseen[] {
  const nose = effect === 'nose';
  const known = new Set(people.join(' ').toLowerCase().split(/[^a-z]+/).filter((w) => w.length > 2 && !STOPS.has(w)));
  // What the rule puts in the picture may be named.
  if (effect === 'bubble') known.add('bubble');
  // Take out what we can show, so "ice cream" and "trash can" are not read as two words.
  let rest = text;
  for (const p of thingsIn(text)) rest = rest.replace(new RegExp(`\\b(?:${THINGS[p].words})\\b`, 'gi'), ' THING ');
  rest = rest.replace(/\b(bakery|town hall|city hall|classroom|class|school ?yard|playground|school|park|market|mansion|palace|living room|sofa|couch|home|house|shop|store|street)\b/gi, ' THING ');
  const t = tokens(rest);
  const out = new Map<string, Unseen>();
  const fine = (w: string) => w === 'thing' || inSet(PLAIN, w.replace(/'s$/, '')) || inSet(known, w.replace(/'s$/, ''));
  t.forEach((w, i) => {
    const bare = w.replace(/'s$/, '');
    if (inSet(known, bare)) return;
    if (inSet(ABSTRACT, bare)) out.set(bare, { word: bare, why: 'abstract' });
    // "watch", "can" and "pan" are verbs too; only their use as a thing counts.
    else if (inSet(UNSHOWABLE, bare) && !['can', 'watch', 'fish', 'ring', 'fire', 'stick', 'paint', 'pan', 'swing', 'slide', 'bat', 'drum', 'button', 'rock', 'tape', 'rain', 'mask', 'net', 'glass', 'orange', 'star', 'table', 'can', 'duck', 'bee'].includes(single(bare))) out.set(bare, { word: bare, why: 'missing' });
    if (bare === 'nose' && !nose) out.set(bare, { word: bare, why: 'missing' });
    if (!/^(a|an|the|my|your|his|her|our|their|this|that|these|those|some|one|two|three|ten|another)$/.test(w)) return;
    const phrase: string[] = [];
    for (let k = i + 1; k < t.length && phrase.length < 4 && /^[a-z]/.test(t[k]) && !STOPS.has(t[k]); k++) phrase.push(t[k]);
    if (!phrase.length || phrase.some(fine) || phrase.every((x) => LOOKS.has(x) || /(est|er)$/.test(x))) return;
    const noun = phrase.findLast((x) => !LOOKS.has(x))!;
    if (!out.has(noun)) out.set(noun, { word: noun, why: 'missing' });
  });
  // "Hands full of rules", "a jam of menus": one thing made of another.
  const poem = text.match(/\b(\w+) (?:full )?of (?:\w+ )?(\w+)\b/gi) ?? [];
  for (const p of poem) {
    const [, a, b] = p.match(/^(\w+) .*?(\w+)$/i)!.map((x) => x.toLowerCase());
    if (/^(all|out|one|some|both|two|three|none|because|instead|front|kind|sort|lot|lots|most|half|part|end|top|side|made|think|thought|piece|slice|box|bag|bottle|afraid|scared|tired|proud|sick|full|rid|any|best|king|queen|taste|smell|picture|photo|each|couple|pair|pile|sure|care|back|middle|bunch|kinds|ahead|speaking|size|member|sign|worth|many|much|more)$/.test(a)) continue;
    if (thingsIn(b).length && thingsIn(a).length === 0 && inSet(PLAIN, a)) continue;
    if (!['it', 'me', 'you', 'us', 'them', 'him', 'her', 'this', 'that', 'course'].includes(b)) out.set(p.toLowerCase(), { word: p.toLowerCase(), why: 'poetry' });
  }
  return [...out.values()];
}
/** Sums as poetry: "minus one bite of honesty". */
export const MATHS = /\b(plus|minus|times|equals|multiplied|divided|percent|squared|per)\b|\b(one|two) part\b|[%=×÷]/i;

