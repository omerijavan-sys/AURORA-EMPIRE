// Forfeits for the wheel. Short names fit on the wheel; the full line is read out after it stops.

export interface Punishment {
  short: string;
  full: string;
  /** A free or gentler choice, always offered when the forfeit costs money or effort not everyone has. */
  swap?: string;
}

export const PUNISHMENTS: Punishment[] = [
  { short: "2 CUPS", full: "Drink 2 cups of water.", swap: "Not thirsty? Sip once and do 5 claps per sip you skip." },
  { short: "20 PUSHUPS", full: "Do 20 pushups. Wall pushups count.", swap: "Cannot do pushups? 20 arm circles." },
  { short: "FUNNY PIC", full: "Post a funny selfie you choose on your Status for 10 minutes.", swap: "No Status? Show the funny face for 20 seconds." },
  { short: "50 BOB", full: "Put 50 KSH in the group pot.", swap: "No coins? Sing for the pot instead: one full chorus." },
  { short: "DANCE", full: "Dance with no music for 30 seconds." },
  { short: "ROAST ME", full: "Roast yourself for 20 seconds. Only yourself." },
  { short: "SERVANT", full: "Serve water to anyone who asks until your next turn." },
  { short: "BABY TALK", full: "Speak like a baby until the next spin." },
  { short: "CHICKEN", full: "Walk around the circle clucking like a proud chicken." },
  { short: "PRAISE", full: "Praise every player with one kind sentence each." },
  { short: "STATUE", full: "Freeze like a statue while the group counts to 30." },
  { short: "SING", full: "Sing a song the group chooses, loud and proud." },
  { short: "SQUATS", full: "Do 15 squats while counting backwards.", swap: "Cannot squat? Count back from 30 in Sheng." },
  { short: "TOUT", full: "Be the matatu tout of this room until your next turn." },
];

/** How many pieces the wheel shows at once. */
export const WHEEL_SIZE = 10;
