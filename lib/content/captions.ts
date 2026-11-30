/** Captions to post with the link or card. */
export const CAPTIONS: readonly string[] = [
  "Send me an anonymous crush confession 👻",
  "Si useme tu. Sitajua ni wewe 👀",
  "Shoot your shot. Your name stays out of it unless you add it 🎯",
  "Kama umekuwa ukiniangalia status, hii ni chance yako 👀",
  "Tell me what you've been too shy to say 💌",
  "Anonymous mode: ON. Confess 🤫",
  "Niambie ukweli, no names needed 💘",
  "Someone here likes me. Prove it 😌",
  "My inbox is open and my heart is nervous 🫣",
  "One confession. No login. Go 👻",
  "Ni nani amekuwa na crush kimya kimya? 👀",
  "Be brave for 10 seconds 💗",
  "I promise to act normal tomorrow 😇",
  "Drop a note and watch me guess 🕵🏾",
  "Wale mnanipenda kimya kimya, form ni hii link 💌",
  "Your secret is safe. Your hints are up to you 🔐",
  "Confess before the semester ends ⏳",
  "I know someone has something to say 👀",
  "No judging, just reading (and blushing) 🥹",
  "Leo ni siku ya kusema ukweli 💬",
  "If you've ever smiled at my status, tap here 🙂",
  "Send a sweet one. Kindness only 💜",
  "Collecting secrets tonight 🌙",
  "Guess who's about to be the main character 💅🏾",
  "Slide in, anonymously 👻",
  "I dare you to make me blush 😳",
  "Ongea sasa, ama unyamaze milele 😂",
  "Crush notes only. Haters, there's a filter 🚫",
  "Tuma note, nita-guess hadi asubuhi 🌅",
  "My crush meter is empty. Help a person out 🥲",
  "What would you tell me if I couldn't know it was you? 💭",
  "Status viewers, this one's for you 👁️",
];

/** Unlocked by the Sheng caption pack drop. */
export const SHENG_PACK: readonly string[] = [
  "Mbogi, nani ananifeel? Tupa note 👻",
  "Usikae na hiyo story, itakuumiza tumbo 😂 Tuma",
  "Rada ni confession. Jina si lazima 🤫",
  "Kama niko kwa roho yako, bonyeza hapa 💘",
  "Leo nimeamua kuskia ukweli, hata kama ni noma 🫣",
  "Wewe msee wa blue ticks, sasa andika 👀",
  "Nitumie kitu poa, nitalala nikitabasamu 😴💗",
  "Form ya leo: unaconfess, mimi naguess 🕵🏾",
  "Hakuna login, hakuna aibu. Shoot 🎯",
  "Crush yangu ya siri, ni zamu yako 💌",
];

/** The text that goes with a shared link. */
export function shareText(caption: string, link: string): string {
  return `${caption}\n${link}`;
}
