/** Story formats that work, each with ready premises. The premise becomes the town rule of a series. */
export interface Format { id: string; label: string; emoji: string; premises: string[]; /** Something is counted above heads. */ counts?: boolean }
export interface Idea { id: string; format: string; premise: string }

export const FORMATS: Format[] = [
  { id: 'thoughts', label: 'Thoughts out loud', emoji: '💭', premises: ['everyone can hear your thoughts', 'your thoughts play on the shop loudspeakers at noon', 'whoever touches you hears your last thought', 'only grandmas can read minds'] },
  { id: 'stat', label: 'Number above heads', emoji: '🔢', counts: true, premises: ['a kindness score floats above every head', 'everybody\'s luck is a number above their head', 'the number above your head is how many people trust you', 'your embarrassment level shows above your head'] },
  { id: 'lie', label: 'The lie that grows', emoji: '🤥', premises: ['every lie you tell comes true for one day', 'your shadow gets bigger with every lie', 'one small lie becomes the town news by lunch', 'when you lie, your clothes change to match the lie'] },
  { id: 'monster', label: 'Feed on fear', emoji: '👹', premises: ['a monster grows whenever someone is scared', 'every fear you say out loud walks around at night', 'the monster only sees people who run', 'a monster moves in next door and everyone pretends it is normal'] },
  { id: 'swap', label: 'Swapped', emoji: '🔄', premises: ['you swap bodies with the first person you high-five', 'on your birthday you swap ages with the oldest person near you', 'everyone wakes up as their neighbor', 'if you copy somebody for a minute, you become them'] },
  { id: 'money', label: 'Money for...', emoji: '💸', counts: true, premises: ['you get money every time somebody laughs at you', 'you pay a dollar for every word you say', 'every step you take earns a dollar', 'you earn money for each secret you keep'] },
  { id: 'freeze', label: 'Everyone freezes', emoji: '🧊', premises: ['everyone freezes at noon except me', 'when I sneeze, the whole town stops moving', 'everyone freezes when they are about to tell me the truth', 'the town freezes whenever I close my eyes'] },
  { id: 'loop', label: 'Time loop', emoji: '🔁', premises: ['the same day repeats until I make one stranger smile', 'every mistake sends me back to breakfast', 'the school bell restarts the day', 'each time I say sorry, the last hour starts again'] },
  { id: 'secret', label: 'Secret identity', emoji: '🕶️', premises: ['one person in town is not human, and nobody knows who', 'my grandma is secretly the town legend', 'the masked hero wears my shoes', 'everybody here has a second name they must hide'] },
  { id: 'rich', label: 'Rich side, poor side', emoji: '🏰', premises: ['the rich district and the poor district swap places every Friday', 'only rich people are allowed to use colors', 'a red line splits the town into rich and poor, and it moves at night', 'the richest person in town must do whatever the poorest one says'] },
  { id: 'wish', label: 'Wishes go wrong', emoji: '🌠', premises: ['every wish comes true, but far too literally', 'whatever you complain about disappears', 'the fountain gives you what the person behind you wants'] },
  { id: 'size', label: 'Growing and shrinking', emoji: '📏', counts: true, premises: ['you grow a little with every brave thing you do', 'you shrink whenever you brag', 'the taller you are, the more rules you get to make'] },
  { id: 'draw', label: 'It becomes real', emoji: '✏️', premises: ['whatever you write on paper becomes real', 'anything you say three times appears behind you', 'the homework you invent starts to happen'] },
];

/** The last ten formats and premises are out, so nothing comes round again soon. */
export const REST = 10;

export function nextIdea(history: readonly Idea[], random: () => number = Math.random): Idea {
  const recent = history.slice(-REST);
  const formats = FORMATS.filter((f) => !recent.some((x) => x.format === f.id));
  const format = formats[Math.floor(random() * formats.length)];
  const last = (p: string) => history.findLastIndex((x) => x.premise === p);
  // The premise of this format that was used longest ago, if ever.
  const oldest = Math.min(...format.premises.map(last));
  const fresh = format.premises.filter((p) => last(p) === oldest);
  const premise = fresh[Math.floor(random() * fresh.length)];
  return { id: `${format.id}:${format.premises.indexOf(premise)}`, format: format.id, premise };
}

export const formatOf = (id: string) => FORMATS.find((f) => f.id === id);
