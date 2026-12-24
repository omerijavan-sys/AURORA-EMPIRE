import { thingsIn } from './things';
import type { TimedScene } from './timeline';
import type { ShotList, Word } from './types';

/** Things and ideas the town has no model for. Their picture pops up the moment the word is said. */
const PICTURES: Record<string, string> = {
  '🌋': 'volcano(es)?', '🚀': 'rockets?|spaceships?|spacecraft', '🌙': 'moon', '☀️': 'sun|sunshine', '⭐': 'stars?', '🌍': 'earth|planet|world', '🪐': 'planets|saturn|jupiter|galaxy|space', '🌊': 'ocean|sea|waves?|tsunami|flood', '🏖️': 'beach', '🏝️': 'island', '⛰️': 'mountains?|hill', '🌲': 'forest|woods|jungle',
  '🏜️': 'desert', '🔥': 'flames?|burn(ed|ing|t)?', '💥': 'explo(de|des|ded|ding|sion)|boom|crash(ed|es)?', '💣': 'bombs?', '⚡': 'lightning|electricity|electric', '🌪️': 'tornado|hurricane', '🌈': 'rainbows?', '❄️': 'ice|icy|frozen', '💧': 'water', '🌧️': 'clouds?', '🕳️': 'holes?|cave|tunnel|pit', '💨': 'wind|smoke|dust',
  '🏠': 'houses?|cottage|hut', '🏰': 'castles?', '🏥': 'hospital', '🏦': 'bank', '🏫': 'college|university', '⛪': 'church', '🕌': 'mosque', '🏢': 'office|building|company', '🏨': 'hotel', '🏪': 'supermarket|mall', '🏟️': 'stadium', '⛺': 'tent|camp', '🌉': 'bridge', '🗼': 'tower', '🏛️': 'museum|temple|government', '🚪': 'gate', '🪟': 'windows?', '🪜': 'ladder|stairs', '🗑️': 'rubbish',
  '✈️': 'planes?|airplanes?|aeroplanes?|jet', '🚁': 'helicopters?', '🚂': 'trains?', '🚌': 'bus|buses|matatu', '🚚': 'trucks?|lorry|van', '🏍️': 'motorbikes?|motorcycles?|boda', '🚢': 'ships?|boats?', '🚑': 'ambulance', '🚓': 'police car', '🚜': 'tractor', '⚓': 'anchor', '🛸': 'ufos?', '⛽': 'petrol|fuel|gas station',
  '🐎': 'horses?|pony', '🦄': 'unicorns?', '🐄': 'cows?|cattle', '🐐': 'goats?', '🐑': 'sheep', '🐖': 'pigs?', '🐔': 'chickens?|hens?|rooster', '🦆': 'ducks?', '🐦': 'birds?|parrot', '🦅': 'eagles?|hawk', '🦉': 'owls?', '🐘': 'elephants?', '🦒': 'giraffes?', '🐒': 'monkeys?|gorilla|ape', '🐻': 'bears?', '🐇': 'rabbits?|bunny', '🐭': 'mouse|mice|rats?', '🐍': 'snakes?', '🐊': 'crocodiles?|alligator', '🐢': 'turtles?|tortoise', '🐸': 'frogs?',
  '🦈': 'sharks?', '🐋': 'whales?', '🐬': 'dolphins?', '🐙': 'octopus', '🦀': 'crabs?', '🐝': 'bees?', '🦋': 'butterfl(y|ies)', '🐜': 'ants?', '🦟': 'mosquito(es)?', '🐛': 'worms?|insects?|bugs?', '🦇': 'bats', '🦍': 'gorillas', '🐪': 'camels?', '🦓': 'zebras?', '🦛': 'hippos?', '🦏': 'rhinos?', '🐾': 'animals?|footprints?|pets?',
  '🍚': 'rice|ugali', '🍜': 'soup|noodles', '🥛': 'milk', '☕': 'coffee|tea', '🍺': 'beer', '🍷': 'wine', '🥩': 'meat|steak', '🍗': 'fried chicken', '🥚': 'yolk', '🧀': 'cheese', '🍟': 'fries|chips', '🥕': 'carrots?', '🌽': 'corn|maize', '🍅': 'tomato(es)?', '🍉': 'watermelons?', '🍇': 'grapes?', '🍓': 'strawberr(y|ies)', '🥭': 'mangos?|mangoes', '🍊': 'oranges', '🍫': 'chocolates?', '🍽️': 'dinner|lunch|breakfast|food|meal|restaurant', '🧂': 'salt',
  '💻': 'computers?|laptops?', '📺': 'tv|television', '🎮': 'video games?|playstation|xbox', '📷': 'photos?|pictures?', '🎧': 'headphones', '📻': 'radio', '🔋': 'battery|batteries', '💡': 'ideas?|lamp|bulb', '🔦': 'torch|flashlight', '📱': 'tiktok|app', '🌐': 'internet|website|wifi', '🤖': 'ai|artificial intelligence', '🛰️': 'satellites?', '🔭': 'telescope', '🔬': 'microscope|science|scientists?', '🧪': 'chemicals?|experiment|laboratory|lab', '🧬': 'dna|genes?',
  '💎': 'diamonds?|jewels?|gems?', '👑': 'kingdom|throne', '💍': 'rings?|wedding|married|marry', '🏆': 'champions?|won the', '🎁': 'surprise party', '🎂': 'birthday', '🎄': 'christmas', '🎃': 'halloween', '🎉': 'party|celebration', '🎵': 'music|songs?|sang|singing', '🎸': 'guitars?', '🥁': 'drums?', '🎹': 'piano', '🎨': 'paint(ed|ing)?|art|artist', '🎬': 'movies?|film|cinema', '🎭': 'theatre|theater', '🎲': 'dice|gambl(e|ed|ing)', '♟️': 'chess', '🧩': 'puzzles?', '🪄': 'magic|magical|spell|wand', '🔮': 'future|crystal ball|curse|cursed',
  '⚽': 'soccer|goal', '🥊': 'box(er|ing)|fights?', '🏊': 'swim|swam|swimming|pool', '🚴': 'cycling', '🏋️': 'gym|workout|muscles?', '🏃': 'marathon', '🥇': 'gold medal|medal', '🎣': 'fishing',
  '🔫': 'guns?', '🏹': 'arrows?', '🛡️': 'shield', '🔪': 'knife|knives', '🔨': 'hammer', '🪓': 'axe', '🔧': 'tools?|fixed', '🪢': 'ropes?', '⛓️': 'chains?', '🔒': 'locked|prison|jail', '🚨': 'alarm|police|siren|emergency', '⚖️': 'court|judge|law', '⚔️': 'war|battle|army', '🧭': 'compass|journey|adventure', '🗺️': 'maps?', '🧳': 'suitcase|luggage|holiday|vacation', '🪦': 'grave|graveyard|died|death|dead', '💀': 'skeletons?|skulls?|bones?', '🩸': 'blood', '🧟': 'zombies?', '🧛': 'vampires?', '🧜': 'mermaids?', '🧚': 'fair(y|ies)', '👽': 'aliens', '👼': 'angels?',
  '🧠': 'brains?|memory|smart|genius', '❤️': 'hearts?|love|loved', '💔': 'broke up|heartbroken|heartbreak', '👀': 'eyes', '👂': 'ears?', '👣': 'feet|foot', '🦷': 'teeth|tooth', '👶': 'born|babies', '💪': 'strong|stronger|strength|power(ful)?', '🤒': 'sick|fever|ill|disease', '💊': 'medicine|pills?', '💉': 'injection|vaccine', '😱': 'nightmare', '💭': 'dreams?|dreamed|dreamt', '🙏': 'prayed?|prayer|praying|god', '🤝': 'deal|agreement|promise[ds]?', '🤫': 'secrets?', '🤐': 'silent|silence',
  '👗': 'dress', '👕': 'shirts?|clothes', '👟': 'shoes?|sneakers', '🧥': 'jacket|coat', '🧦': 'socks?', '👓': 'glasses', '⌚': 'wristwatch', '🧸': 'toys?|teddy bear|doll', '🪑': 'chairs?', '🚿': 'shower|bath', '🚽': 'toilet', '🧼': 'soap|cleaned', '🪥': 'toothbrush', '🧹': 'broom', '📰': 'newspapers?|news', '📦': 'packages?|parcel|delivery', '🏷️': 'price|expensive', '💸': 'broke|poor|debt|paid', '💰': 'rich|fortune|millionaire|billionaire|million|billion|salary', '📈': 'grew|growing|growth|increased?|profit', '📉': 'dropped by|decreased?', '🏗️': 'built|building a', '💼': 'jobs?|business|worker',
  '⏰': 'late|hurry', '⏳': 'years|centuries|hours|minutes', '📅': 'months?', '🗳️': 'vote|election|president', '🎓': 'graduat(e|ed|ion)|degree', '📚': 'library|studied|studying|knowledge|learn(ed)?', '🧮': 'math|maths', '📜': 'history|ancient', '🏺': 'pyramids?|egypt|pharaoh', '🦖': 'dinosaurs', '🌱': 'plants?|seeds?|farm(er|ing)?', '🍃': 'lea(f|ves)', '🌵': 'cactus', '🍄': 'mushrooms?', '🪨': 'rocks?|stones?', '🧱': 'walls?|bricks?', '🎯': 'target|goals|success(ful)?', '❌': 'wrong|mistakes?|failed?', '✅': 'correct', '❓': 'mystery|mysterious|question', '🚫': 'forbidden|banned|not allowed',
};
/** One of these reads differently as a verb or in passing: only with a word like "the" or "a" in front. */
const NOUN_ONLY = /^(sun|stars?|space|sea|waves?|world|earth|bank|office|company|building|tower|gate|holes?|pit|wind|bears?|bus|jet|van|ships?|bugs?|chips|corn|app|lab|art|film|film|ring|rings|fights?|goal|pool|tools?|shield|court|law|battle|deal|memory|power|ears?|dress|coat|plants?|rocks?|walls?|target|price|question|ice|water|smoke|dust|clouds?|house|houses|box(er|ing)|judge|chains?|dead|ill|news|jobs?|bath|camp|farm)$/i;
const LIST = Object.entries(PICTURES).map(([emoji, words]) => [emoji, new RegExp(`^(?:${words})$`, 'i')] as const);
const bare = (w: string) => w.toLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '').replace(/['’]s$/, '');

/** The picture for word i of a text, or null. Whatever stands in the town as a real thing needs none. */
export function pictureOf(words: string[], i: number): string | null {
  const w = bare(words[i]);
  if (w.length < 2 || thingsIn(w).length) return null;
  const pair = i ? `${bare(words[i - 1])} ${w}` : '';
  const hit = LIST.find(([, re]) => pair && re.test(pair)) ?? LIST.find(([, re]) => re.test(w));
  if (!hit) return null;
  if (NOUN_ONLY.test(w) && !words.slice(Math.max(0, i - 3), i).some((x) => /^(a|an|the|this|that|his|her|my|your|their|our|its|of|in|on|into|every|each|two|three|many|some|big|huge|new|old|to|at|under|with)$/i.test(bare(x)))) return null;
  return hit[0];
}
/** The first emoji of a text a director sent, or null. */
export const emojiIn = (s: string): string | null => s.match(/\p{Extended_Pictographic}\uFE0F?(?:\u200D\p{Extended_Pictographic}\uFE0F?)*/u)?.[0] ?? null;

/** When which picture is up. Never two at once, and with some air in between. */
export function picturesOf(shots: ShotList, times: TimedScene[], words: Word[]): Array<{ at: number; until: number; emoji: string }> {
  const out: Array<{ at: number; until: number; emoji: string }> = [], texts = words.map((w) => w.text), air = shots.talk?.told ? 0.7 : 2.4;
  const put = (at: number, emoji: string) => {
    const last = out.at(-1);
    if (last && (at < last.until + air || (last.emoji === emoji && at < last.until + 6))) return;
    out.push({ at, until: at + 1.5, emoji });
  };
  shots.scenes.forEach((s, i) => {
    const { start, end } = times[i], from = words.findIndex((w) => w.start >= start - 0.15), mine = from < 0 ? [] : words.slice(from).flatMap((w, k) => (w.start < end - 0.1 ? [from + k] : []));
    const said = mine.flatMap((k) => { const emoji = pictureOf(texts, k); return emoji ? [{ at: words[k].start, emoji }] : []; });
    // What the director adds, when the words themselves bring up nothing.
    if (s.picture && !said.length) said.push({ at: start + Math.min(0.5, (end - start) * 0.3), emoji: s.picture });
    for (const x of said) put(x.at, x.emoji);
  });
  return out;
}
