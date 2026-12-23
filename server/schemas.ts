import { PALETTES } from '../engine/color.ts';
import { ENTRANCES, IDLES, SETS, TRANSITIONS } from '../engine/types.ts';
import type { Schema } from './openrouter.ts';

/** Every field required and no unions: the plainest dialect of JSON Schema, which every provider's strict mode accepts. */
const str = (description?: string) => ({ type: 'string', ...(description ? { description } : {}) });
const num = (description?: string) => ({ type: 'number', ...(description ? { description } : {}) });
const int = (description?: string) => ({ type: 'integer', ...(description ? { description } : {}) });
const pick = (values: readonly string[], description?: string) => ({ type: 'string', enum: [...values], ...(description ? { description } : {}) });
const many = (items: object, description?: string) => ({ type: 'array', items, ...(description ? { description } : {}) });
const rec = (properties: Record<string, object>, description?: string) => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false, ...(description ? { description } : {}) });

export const SCRIPT: Schema = { name: 'script', schema: rec({
  title: str('Up to six words, no colon'),
  facts: many(rec({ claim: str(), source: str('Name of the source'), url: str('Copied exactly from the notes') }), 'Only claims the script relies on and the notes support'),
  scenes: many(rec({ title: str('Two to four words'), intent: str('The one picture this scene is, in one sentence, and the one thing that changes in it'), lines: many(str('One spoken sentence, or two short ones. 8 to 22 words'), 'Three or four narration beats') })),
}) };

export const DIRECTION: Schema = { name: 'direction', schema: rec({
  palette: pick(Object.keys(PALETTES)),
  look: str('Two sentences every artist on this film will follow'),
  scenes: many(rec({ set: pick(SETS), seed: int('1 to 999. Reuse a seed to return to the same place'), transition: pick(TRANSITIONS), note: str('One or two sentences. The one thing to look at, where it stands, and the one thing that happens to it') }), 'One per scene, in order'),
  props: many(rec({ id: str('short-kebab-case'), name: str(), brief: str('The object alone: its shape, two or three parts, main colour token. Then the one part that opens, or "nothing moves"') }), 'Things the library does not have. May be empty'),
}) };

const cue = { beat: int('Index of the narration beat, from 0'), at: num('0 is the start of that beat, 1 is its end') };
export const STAGING: Schema = { name: 'staging', schema: rec({
  actors: many(rec({
    id: str('short-kebab-case'), art: str('A library id, a prop id, or label, counter, arrow, ring, bars, chart, shadow, water'),
    text: str('Words for label. "{n} years" for counter. "30:Coal|62:Solar" for bars. "3, 5, 4, 8" for chart. Otherwise ""'),
    x: num(), y: num(), size: num('Height'), rot: num('Degrees'), depth: num('0.1 far to 1.6 near. 1 is normal'), flip: { type: 'boolean' },
    tint: str('Palette token to recolour with, or ""'), idle: pick(IDLES),
    enter: rec({ ...cue, how: pick(ENTRANCES) }),
    exit: rec({ beat: int('-1 to stay until the end'), at: num(), how: pick(ENTRANCES) }),
    moves: many(rec({ ...cue, dur: num('Seconds'), x: num(), y: num(), size: num(), rot: num(), opacity: num('0 to 1') }), 'Each move states the full new position. Repeat a value to keep it'),
    act: rec({ beat: int('The beat when its door, lid or flap opens. -1 if nothing opens'), at: num() }),
    copies: rec({ n: int('1 for a single one, up to 60 for a crowd'), w: num('Width of the area to spread over'), h: num('Height of that area. 0 for a row along the ground') }),
    from: num('counter: first number. arrow: how far right the tip is. shadow: its width. chart: 1 for a widening band behind the line. Otherwise 0'), to: num('counter: last number. arrow: how far down the tip is. Otherwise 0'),
  })),
  camera: many(rec({ ...cue, dur: num('Seconds'), x: num('Look at, 0 to 1600'), y: num('Look at, 0 to 900'), zoom: num('1 is the full stage, 2 is twice as close') })),
}) };

export const REVIEW: Schema = { name: 'review', schema: rec({
  verdict: pick(['good', 'fix']),
  fixes: many(str('One concrete change to one named actor or camera move. Taking something away is usually the best one'), 'At most five, most important first. Empty when good'),
}) };

export const REVISION: Schema = { name: 'revision', schema: rec({
  reply: str('One short sentence saying what changed'),
  title: str(), set: pick(SETS),
  lines: many(str(), 'The narration. Repeat it word for word unless the request is about the words'),
  staging: STAGING.schema,
}) };
