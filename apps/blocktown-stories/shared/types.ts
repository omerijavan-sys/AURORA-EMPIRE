export const LOCATIONS = ['town', 'market', 'richArea', 'park', 'suburb', 'schoolyard', 'classroom', 'bakery', 'townHall', 'home'] as const;
/** Rooms: no street, no sky. */
export const INDOORS: ReadonlySet<string> = new Set(['classroom', 'bakery', 'home']);
export const ACTIONS = ['idle', 'walk', 'run', 'point', 'laugh', 'cry', 'mew', 'shrug', 'fall', 'jump', 'dance', 'write', 'throw', 'handPaper', 'walkAway', 'armsCrossed', 'facepalm', 'celebrate', 'sit', 'standUp', 'roar', 'chase', 'stomp', 'fly', 'hop',
  'talk', 'hold', 'catch', 'eat', 'open', 'ride', 'drop', 'give', 'take', 'wear', 'scared', 'think', 'wave', 'nod', 'sleep', 'hug', 'hit'] as const;
export const EMOTIONS = ['happy', 'sad', 'shocked', 'cool', 'angry', 'love', 'embarrassed', 'scared'] as const;
/** Every way a shot can be framed. See src/engine/lens.ts for the camera positions. */
export const DIRECTOR_SHOTS = ['aerial', 'cityWide', 'crowdPan', 'sideTracking', 'frontTracking', 'overShoulder', 'twoShot', 'closeup', 'statInsert', 'lowAngle', 'highAngle', 'reaction', 'pushIn', 'craneReveal', 'whipPan', 'pov', 'dutchTilt', 'orbit'] as const;
/** medium: the speaker from the hips up, with what they hold. finale: the wide last shot of two rivals. */
export const SHOT_TYPES = [...DIRECTOR_SHOTS, 'medium', 'finale'] as const;
export const CAMERA_MOVES = ['static', 'pan', 'track', 'push', 'pull', 'crane', 'orbit', 'whip'] as const;
export const TRANSITIONS = ['cut', 'whip'] as const;
export const CREATURES = ['human', 'monster', 'dragon', 'ghost', 'slime', 'spider', 'robot', 'dog', 'cat'] as const;
/** Everything the engine can put in somebody's hands or on the street. The writer may name nothing else. See props.ts in the engine for the models. */
export const PROPS = ['none', 'paper', 'pen', 'letter', 'phone', 'apple', 'homework', 'calendar',
  'mailbox', 'croissant', 'bike', 'ball', 'feather', 'money', 'coin', 'book', 'door', 'trashcan', 'sign', 'gift', 'key', 'crown', 'sunglasses',
  'cake', 'pizza', 'icecream', 'banana', 'burger', 'cookie', 'egg', 'candy', 'balloon', 'backpack', 'mirror', 'clock', 'flower', 'trophy', 'camera', 'bell', 'hat', 'umbrella', 'microphone', 'potion', 'bench', 'tree',
  'car', 'bed', 'chest', 'sword', 'fire', 'bread', 'fish'] as const;
/** Weather and time of day. */
export const SKIES = ['day', 'sunset', 'night', 'rain', 'storm', 'snow'] as const;
/** What happens to a body, or to a thing, each time the rule of the town strikes. */
export const EFFECTS = ['none', 'nose', 'bighead', 'giant', 'tiny', 'hair', 'float', 'green', 'freeze', 'glow', 'shadow', 'bubble', 'monster', 'prop'] as const;
/** The shots a writer may ask for. */
export const LINE_SHOTS = ['closeup', 'medium', 'twoShot', 'overShoulder', 'lowAngle', 'reaction', 'wide', 'tracking'] as const;
export const REACTIONS = ['none', 'gasp', 'laugh', 'scared', 'angry', 'cry', 'shrug', 'facepalm', 'cheer', 'think', 'cool'] as const;
export const PARTS = ['hook', 'problem', 'escalation', 'twist', 'cliffhanger'] as const;
export const HAIR_STYLES = ['spiky', 'short', 'bun', 'long', 'flat', 'curly', 'bald'] as const;
export const ACCESSORIES = ['none', 'sunglasses', 'pearls', 'glasses', 'cap', 'bow', 'headphones'] as const;
export const DECALS = ['star', 'lightning', 'heart', 'hoodie', 'dress', 'plain'] as const;

export type Location = (typeof LOCATIONS)[number];
/** Places of the free plan. The others look most like the one named here. */
const CLOSED: Partial<Record<Location, Location>> = { richArea: 'town', suburb: 'park', classroom: 'schoolyard', townHall: 'town' };
export const FREE_LOCATIONS = LOCATIONS.filter((l) => !CLOSED[l]);
export const freePlace = (l: Location): Location => CLOSED[l] ?? l;
export type Action = (typeof ACTIONS)[number];
export type Emotion = (typeof EMOTIONS)[number];
export type ShotType = (typeof SHOT_TYPES)[number];
export type CameraMove = (typeof CAMERA_MOVES)[number];
export type Transition = (typeof TRANSITIONS)[number];
export type Prop = (typeof PROPS)[number];
export type Sky = (typeof SKIES)[number];
export type Effect = (typeof EFFECTS)[number];
export type LineShot = (typeof LINE_SHOTS)[number];
export type Reaction = (typeof REACTIONS)[number];
export type Part = (typeof PARTS)[number];
export type HairStyle = (typeof HAIR_STYLES)[number];
export type Accessory = (typeof ACCESSORIES)[number];
export type CreatureType = (typeof CREATURES)[number];
export type Decal = (typeof DECALS)[number];

/** A number floating above someone's head, only for stories that have one. */
export interface Stat { label: string; value: number; color: string; icon: string }

export interface Character {
  id: string;
  name: string;
  /** Anything but 'human' gets its own body, not a recoloured person. */
  creatureType: CreatureType;
  /** For creatures this is the body colour. */
  shirtColor: string;
  pantsColor: string;
  hairColor: string;
  hairStyle: HairStyle;
  skin: string;
  accessory: Accessory;
  stat: Stat | null;
  decal: Decal;
  /** An id from CAST_VOICES. */
  voice?: string;
}
export interface Actor { id: string; action: Action; emotion: Emotion; statDelta: number | null }
/** One line of a dialogue script, with everything the stage needs to show it. */
export interface Line {
  /** A name from the cast, or "Narrator". */
  speaker: string;
  line: string;
  action: Action; emotion: Emotion;
  /** Who they talk to, and what that person does about it. */
  to: string; react: Reaction;
  prop: Prop; location: Location; shot: LineShot;
  part: Part;
  /** The rule strikes on this line, and whom ("" = nobody). */
  rule: string;
  /** Change of the number above the hero's head, or 0. */
  delta: number;
  /** Told stories: who else is in it, whether somebody is quoted, the weather, and an emoji for what the town has no model of. `to` is who does it. */
  with?: string; says?: boolean; sky?: Sky; picture?: string;
}
export type ThingUse = 'hold' | 'throw' | 'catch' | 'eat' | 'open' | 'ride' | 'drop' | 'give' | 'take' | 'wear' | 'worn' | 'stand' | 'lie' | 'thought';
/** A thing on the stage during one scene. It keeps its id for as long as it is the same thing. */
export interface Thing {
  id: string; kind: Prop; use: ThingUse;
  /** Who has it, and who gets it. */
  by: string; to: string | null;
  /** Its size at the start and the end of the scene. */
  from: number; size: number;
  /** It pops into being in this scene. */
  fresh: boolean;
  /** Somebody's long nose or big head is stuck in it: whoever `by` is. */
  poked?: boolean;
}
/** The rule strikes: how far it has got before and after, 0 to 1. */
export interface Strike { who: string; kind: Effect; from: number; to: number }

/** The director's wish for a scene. The editor (cinema.ts) cuts it into shots and keeps them varied. */
export interface Scene {
  text: string; location: Location; actors: Actor[]; prop: Prop;
  shotType: ShotType; cameraMove: CameraMove;
  /** A character id, or 'crowd' or 'city'. */
  focusCharacter: string; secondaryCharacter: string | null;
  /** Seconds the first shot should last. */
  duration: number; transition: Transition;
  /** Dialogue scripts only: who says this (null = the narrator), what is on stage, and what the listener does. */
  speaker?: string | null; things?: Thing[]; strike?: Strike | null; listener?: string | null; react?: Reaction; wants?: LineShot; part?: Part;
  sky?: Sky; picture?: string;
}
export interface ShotList {
  title: string; characters: Character[]; scenes: Scene[];
  /** Made from a dialogue script: people stand and talk to each other, and the last shot holds this text. */
  talk?: { ending: string; /** A narrator tells it. */ told?: boolean };
}

/** One spoken word. Times are in seconds. */
export interface Word { text: string; start: number; end: number }

export const HERO: Character = {
  id: 'hero', name: 'Me', creatureType: 'human', shirtColor: '#1e6fe8', pantsColor: '#1c2a5e', hairColor: '#7a4320',
  hairStyle: 'spiky', skin: '#ffd0a1', accessory: 'none', stat: null, decal: 'star',
};
