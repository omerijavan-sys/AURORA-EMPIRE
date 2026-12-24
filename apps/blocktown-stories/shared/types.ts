export const LOCATIONS = ['town', 'market', 'richArea', 'park', 'suburb', 'schoolyard', 'classroom'] as const;
export const ACTIONS = ['idle', 'walk', 'run', 'point', 'laugh', 'cry', 'mew', 'shrug', 'fall', 'jump', 'dance', 'write', 'throw', 'handPaper', 'walkAway', 'armsCrossed', 'facepalm', 'celebrate', 'sit', 'standUp', 'roar', 'chase', 'stomp', 'fly', 'hop'] as const;
export const EMOTIONS = ['happy', 'sad', 'shocked', 'cool', 'angry', 'love', 'embarrassed'] as const;
/** Every way a shot can be framed. See src/engine/lens.ts for the camera positions. */
export const SHOT_TYPES = ['aerial', 'cityWide', 'crowdPan', 'sideTracking', 'frontTracking', 'overShoulder', 'twoShot', 'closeup', 'statInsert', 'lowAngle', 'highAngle', 'reaction', 'pushIn', 'craneReveal', 'whipPan', 'pov', 'dutchTilt', 'orbit'] as const;
export const CAMERA_MOVES = ['static', 'pan', 'track', 'push', 'pull', 'crane', 'orbit', 'whip'] as const;
export const TRANSITIONS = ['cut', 'whip'] as const;
export const CREATURES = ['human', 'monster', 'dragon', 'ghost', 'slime', 'spider', 'robot', 'dog', 'cat'] as const;
export const PROPS = ['none', 'paper', 'pen', 'letter', 'phone', 'apple', 'homework', 'calendar'] as const;
export const HAIR_STYLES = ['spiky', 'short', 'bun', 'long', 'flat', 'curly', 'bald'] as const;
export const ACCESSORIES = ['none', 'sunglasses', 'pearls', 'glasses', 'cap', 'bow', 'headphones'] as const;
export const DECALS = ['star', 'lightning', 'heart', 'hoodie', 'dress', 'plain'] as const;

export type Location = (typeof LOCATIONS)[number];
export type Action = (typeof ACTIONS)[number];
export type Emotion = (typeof EMOTIONS)[number];
export type ShotType = (typeof SHOT_TYPES)[number];
export type CameraMove = (typeof CAMERA_MOVES)[number];
export type Transition = (typeof TRANSITIONS)[number];
export type Prop = (typeof PROPS)[number];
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
}
export interface Actor { id: string; action: Action; emotion: Emotion; statDelta: number | null }
/** The director's wish for a scene. The editor (cinema.ts) cuts it into shots and keeps them varied. */
export interface Scene {
  text: string; location: Location; actors: Actor[]; prop: Prop;
  shotType: ShotType; cameraMove: CameraMove;
  /** A character id, or 'crowd' or 'city'. */
  focusCharacter: string; secondaryCharacter: string | null;
  /** Seconds the first shot should last. */
  duration: number; transition: Transition;
}
export interface ShotList { title: string; characters: Character[]; scenes: Scene[] }

/** One spoken word. Times are in seconds. */
export interface Word { text: string; start: number; end: number }

export const HERO: Character = {
  id: 'hero', name: 'Me', creatureType: 'human', shirtColor: '#1e6fe8', pantsColor: '#1c2a5e', hairColor: '#7a4320',
  hairStyle: 'spiky', skin: '#ffd0a1', accessory: 'none', stat: null, decal: 'star',
};
