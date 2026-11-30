/**
 * Clues a sender can choose. The app never guesses or invents one for them.
 * They are warm and vague on purpose: nothing about where someone lives or their movements.
 */
export const CLUES: ReadonlyArray<{ group: string; clues: readonly string[] }> = [
  {
    group: "How we cross paths",
    clues: [
      "We've had a class together",
      "I sit near you in class",
      "We've been in the same group assignment",
      "We're in the same group chat",
      "We met at a party",
      "We've queued at the same kibandaski",
      "We've shared a matatu",
      "We study at the same library",
      "We have a friend in common",
      "We go to the same church or mosque events",
      "We've played on the same team",
      "We're in the same club",
      "We met during orientation",
      "We've worked on something together",
      "We've only ever talked online",
      "We've met exactly once",
      "We talk almost every day",
      "We used to talk a lot",
    ],
  },
  {
    group: "What I do",
    clues: [
      "I watch your Status every day",
      "I laugh at your jokes before anyone else",
      "I've liked your posts quietly",
      "I once helped you with an assignment",
      "I've borrowed your charger",
      "I've lent you a pen",
      "I always save you a seat",
      "I've replied to your Status more than once",
      "I pretend to be busy when you walk in",
      "I've started a chat and deleted it",
      "I hype you up when you're not around",
      "I've asked you for notes I already had",
      "I send you memes",
      "I once shared food with you",
      "I get nervous when you sit close",
      "I always say hi first",
      "I never say hi first",
      "I voted for you",
    ],
  },
  {
    group: "What I noticed",
    clues: [
      "Your smile got me first",
      "It was your voice",
      "It was the way you explain things",
      "It was your sense of style",
      "It was your music taste",
      "It was how you treat people",
      "It was your confidence",
      "It was how quiet you are",
      "It was one thing you said that you've probably forgotten",
      "It was your laugh",
      "It was your ambition",
      "It was your handwriting",
    ],
  },
  {
    group: "About me",
    clues: [
      "You've said my name before",
      "You think I'm just a friend",
      "You'd be surprised it's me",
      "You might already suspect me",
      "I'm shyer than I look",
      "I'm louder than you'd expect from a secret admirer",
      "I'm the funny one in my circle",
      "I usually have earphones in",
      "I'm taller than you",
      "I'm shorter than you",
      "My name is in your contacts",
      "You and I have a photo together",
      "I'm good at one thing you're bad at",
      "You once did me a favour",
    ],
  },
];

/** Unlocked for senders by the "extra clues" drop. */
export const BONUS_CLUES: readonly string[] = [
  "I think about one conversation we had far too much",
  "You have a nickname for me",
  "I've defended you in an argument",
  "I was there on your best day this sem",
  "I'd know your order at the kibandaski",
  "You've complimented me and forgot",
  "I almost told you last week",
  "I'm reading your page right now and smiling",
  "We've disagreed about football",
  "I still have something you gave me",
  "You taught me something",
  "I'm the person who always asks if you've eaten",
];

export function allClues(includeBonus: boolean): string[] {
  const base = CLUES.flatMap((g) => g.clues);
  return includeBonus ? [...base, ...BONUS_CLUES] : base;
}

/** Quick openers for the message box. */
export const STARTERS: readonly string[] = [
  "I like you.",
  "You have a nice smile.",
  "I've had a crush on you since first year.",
  "Niko na crush kwako, ukijua ni mimi usicheke.",
  "You make boring days better.",
  "Si uniambie kama niko na chance?",
];
