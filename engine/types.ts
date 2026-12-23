/** The film format. Agents write it, the engine draws it, the site edits it. */

export const W = 1600;
export const H = 900;

export const TOKENS = [
  'night', 'dusk', 'haze', // backdrop, dark to light
  'far', 'mid', 'near', // scenery layers, back to front
  'sun', 'hot', 'cool', 'leaf', // accents
  'paper', 'ink', // lightest, darkest
] as const;
export type Token = (typeof TOKENS)[number];
export type Palette = { name: string } & Record<Token, string>;

/** The first row loops for as long as the drawing is on stage. The second happens once, when the actor is told to act. */
export const PART_MOTIONS = ['still', 'sway', 'bob', 'spin', 'blink', 'flap', 'pulse', 'flicker',
  'door', 'fold', 'lift', 'fall'] as const;
export type PartMotion = (typeof PART_MOTIONS)[number];

export type Matrix = [number, number, number, number, number, number];

export type Shape = {
  d: string;
  m?: Matrix;
  /** Palette token, optionally stepped: "hot", "hot-2", "sun+1". Hex also works. */
  fill?: string;
  stroke?: string;
  sw?: number;
  o?: number;
  evenodd?: boolean;
};
export type Part = { id: string; motion: PartMotion; pivot: [number, number]; shapes: Shape[] };
export type Rig = { id: string; name: string; w: number; h: number; parts: Part[] };

export const SETS = ['space', 'sky', 'night', 'shore', 'city', 'ocean', 'underground', 'cells', 'forest', 'desert', 'ice', 'room', 'plain'] as const;
export type SetKind = (typeof SETS)[number];
/** Sets with solid ground, at y 800. */
export const GROUND: readonly SetKind[] = ['sky', 'night', 'shore', 'city', 'forest', 'desert', 'ice', 'room'];

export const IDLES = ['float', 'breathe', 'sway', 'spin', 'still'] as const;
export type Idle = (typeof IDLES)[number];

export const ENTRANCES = ['pop', 'rise', 'drop', 'left', 'right', 'grow', 'fade', 'none'] as const;
export type Entrance = (typeof ENTRANCES)[number];

export const TRANSITIONS = ['iris', 'push', 'drop', 'cut'] as const;
export type Transition = (typeof TRANSITIONS)[number];

/** Drawn by the engine instead of a rig. */
export const SPECIALS = ['label', 'counter', 'arrow', 'ring', 'bars', 'chart', 'shadow', 'water'] as const;
export type Special = (typeof SPECIALS)[number];

/** A moment inside a scene: which beat, and how far through it (0..1). */
export type Cue = { beat: number; at: number };

export type Beat = { id: string; say: string; sec: number; audio?: string };

export type Move = Cue & {
  dur: number;
  x?: number | null;
  y?: number | null;
  size?: number | null;
  rot?: number | null;
  opacity?: number | null;
};

export type Actor = {
  id: string;
  /** Library rig, a rig drawn for this film, or a special. */
  art: string;
  /** Words for label and counter ("{n} light years"), or "3:Coal|9:Solar" for bars. */
  text?: string | null;
  /** Centre, in stage units. */
  x: number;
  y: number;
  /** Height in stage units. */
  size: number;
  rot: number;
  /** 0 is far away, 1 is where the action is, 2 is right against the lens. */
  depth: number;
  flip?: boolean;
  tint?: string | null;
  idle: Idle;
  enter: Cue & { how: Entrance };
  exit?: (Cue & { how: Entrance }) | null;
  moves: Move[];
  /** When the parts that open do so: a door swings, a lid lifts. Without it they stay shut. */
  act?: Cue | null;
  /** Scatter copies through a w by h area around x, y. */
  copies?: { n: number; w: number; h: number } | null;
  /** counter: start and end. arrow: end point relative to x, y. shadow: `from` is its width. */
  from?: number | null;
  to?: number | null;
};

export type CameraMove = Cue & { dur: number; x: number; y: number; zoom: number };

export type SceneStage = 'waiting' | 'animating' | 'reviewing' | 'revising' | 'ready' | 'failed';

export type Scene = {
  id: string;
  title: string;
  intent: string;
  set: SetKind;
  seed: number;
  beats: Beat[];
  actors: Actor[];
  camera: CameraMove[];
  transition: Transition;
  stage: SceneStage;
  note?: string;
};

export type Fact = { claim: string; source: string; url: string };

export const ROLES = ['researcher', 'writer', 'director', 'illustrator', 'animator', 'critic', 'editor', 'narrator'] as const;
export type Role = (typeof ROLES)[number];

export type FilmStage = 'working' | 'ready' | 'stopped' | 'failed';

export type PropOrder = { id: string; name: string; brief: string; status: 'waiting' | 'drawing' | 'done' | 'failed' };

export type Film = {
  id: string;
  topic: string;
  title: string;
  createdAt: string;
  stage: FilmStage;
  error?: string;
  palette: Palette;
  look: string;
  facts: Fact[];
  props: PropOrder[];
  rigs: Rig[];
  scenes: Scene[];
  options: { scenes: number; research: boolean; narrate: boolean };
  spend: Partial<Record<Role, number>>;
  /** Who reads this film, so a line changed later comes back in the same voice. */
  voice?: { model: string; voice: string };
  sample?: boolean;
};
