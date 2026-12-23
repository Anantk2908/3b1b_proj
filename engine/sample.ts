import { PALETTES } from './color.ts';
import { readingTime } from './time.ts';
import type { Actor, CameraMove, Film, Scene, SetKind, Transition } from './types.ts';

/** Written and staged by hand, so the site has something real to play before there is an API key. */

type A = Partial<Actor> & Pick<Actor, 'id' | 'art' | 'x' | 'y' | 'size'>;
const actor = (a: A): Actor => ({ rot: 0, depth: 1, idle: 'float', enter: { beat: 0, at: 0, how: 'pop' }, moves: [], ...a });

function scene(id: string, title: string, set: SetKind, seed: number, transition: Transition, intent: string, lines: string[], actors: A[], camera: CameraMove[]): Scene {
  return { id, title, set, seed, transition, intent, stage: 'ready', camera, actors: actors.map(actor), beats: lines.map((say, i) => ({ id: `${id}-${i}`, say, sec: readingTime(say) })) };
}

export const SAMPLE: Film = {
  id: 'sample',
  sample: true,
  topic: 'Why is the sky dark at night?',
  title: 'Why the night is dark',
  createdAt: '2026-12-23T00:00:00.000Z',
  stage: 'ready',
  palette: PALETTES.deepfield,
  look: 'Quiet and cold, with one warm thing in every shot.',
  facts: [
    { claim: 'An endless, unchanging universe full of stars would have a bright night sky. That puzzle is called Olbers\u2019s paradox.', source: 'Wikipedia: Olbers\u2019s paradox', url: 'https://en.wikipedia.org/wiki/Olbers%27s_paradox' },
    { claim: 'The universe is about 13.8 billion years old.', source: 'Wikipedia: Age of the universe', url: 'https://en.wikipedia.org/wiki/Age_of_the_universe' },
    { claim: 'The oldest light now reaches us as microwaves, at about 2.7 degrees above absolute zero.', source: 'Wikipedia: Cosmic microwave background', url: 'https://en.wikipedia.org/wiki/Cosmic_microwave_background' },
  ],
  props: [], rigs: [],
  options: { scenes: 5, research: false, narrate: false },
  spend: {},
  scenes: [
    scene('s1', 'Look up', 'ice', 11, 'cut', 'One small person, one telescope, a great deal of night.', [
      'Look up on a clear night. Stars, and between them, black.',
      'That black is strange. It should not be there.',
    ], [
      { id: 'stars', art: 'star', x: 800, y: 190, size: 62, depth: 0.3, copies: { n: 16, w: 1700, h: 330 }, enter: { beat: 0, at: 0.05, how: 'pop' } },
      { id: 'moon', art: 'moon', x: 1280, y: 220, size: 210, depth: 0.4, enter: { beat: 0, at: 0, how: 'rise' } },
      { id: 'pines', art: 'pine', x: 250, y: 660, size: 330, depth: 0.75, idle: 'still', copies: { n: 4, w: 560, h: 40 }, enter: { beat: 0, at: 0, how: 'grow' } },
      { id: 'telescope', art: 'telescope', x: 900, y: 690, size: 270, idle: 'still', enter: { beat: 0, at: 0.25, how: 'drop' } },
      { id: 'watcher', art: 'critter', x: 690, y: 705, size: 230, idle: 'breathe', enter: { beat: 0, at: 0.35, how: 'rise' }, moves: [{ beat: 1, at: 0.1, dur: 0.5, rot: -9 }] },
      { id: 'why', art: 'label', text: 'so why is it dark?', x: 800, y: 420, size: 82, tint: 'sun', idle: 'sway', enter: { beat: 1, at: 0.3, how: 'pop' } },
    ], [{ beat: 0, at: 0, dur: 0.05, x: 800, y: 520, zoom: 1.35 }, { beat: 0, at: 0.05, dur: 5, x: 800, y: 450, zoom: 1 }]),

    scene('s2', 'The forest problem', 'forest', 4, 'iris', 'Trees behind trees behind trees, then the same thing with stars.', [
      'Stand in a big enough forest, and every direction ends at a tree.',
      'If space went on forever, every direction would end at a star.',
      'The whole sky should blaze like the face of the Sun.',
    ], [
      { id: 'walker', art: 'critter', x: 800, y: 690, size: 280, tint: 'sun', idle: 'breathe', enter: { beat: 0, at: 0.05, how: 'rise' }, moves: [{ beat: 0, at: 0.5, dur: 0.6, rot: 10 }, { beat: 0, at: 0.75, dur: 0.6, rot: -10 }] },
      { id: 'pines-near', art: 'pine', x: 800, y: 560, size: 620, depth: 1.35, idle: 'still', copies: { n: 5, w: 2300, h: 40 }, enter: { beat: 0, at: 0.2, how: 'grow' }, exit: { beat: 1, at: 0.1, how: 'drop' } },
      { id: 'tree-label', art: 'label', text: 'tree. tree. tree.', x: 800, y: 330, size: 80, idle: 'sway', enter: { beat: 0, at: 0.55, how: 'pop' }, exit: { beat: 1, at: 0.05, how: 'drop' } },
      { id: 'starfield', art: 'star', x: 800, y: 330, size: 150, depth: 0.7, copies: { n: 34, w: 1700, h: 620 }, enter: { beat: 1, at: 0.2, how: 'pop' } },
      { id: 'suns', art: 'sun', x: 800, y: 380, size: 330, depth: 0.8, copies: { n: 24, w: 1800, h: 820 }, enter: { beat: 2, at: 0, how: 'pop' } },
      { id: 'ouch', art: 'label', text: 'ow', x: 990, y: 500, size: 86, tint: 'paper', idle: 'sway', enter: { beat: 2, at: 0.6, how: 'pop' } },
    ], [{ beat: 0, at: 0, dur: 0.05, x: 800, y: 450, zoom: 1.2 }, { beat: 0, at: 0.05, dur: 4, x: 800, y: 450, zoom: 1.05 }, { beat: 2, at: 0, dur: 3, x: 800, y: 480, zoom: 1.25 }]),

    scene('s3', 'Light is late', 'space', 23, 'iris', 'A star sends its light across a very wide gap. It has not arrived.', [
      'So something is missing, and it is time.',
      'The universe is about 13.8 billion years old, and light is not instant.',
      'Most starlight is still on its way.',
    ], [
      { id: 'early-stars', art: 'star', x: 800, y: 430, size: 70, depth: 0.6, idle: 'float', enter: { beat: 0, at: 0.05, how: 'pop' }, copies: { n: 16, w: 1700, h: 760 } },
      { id: 'clock', art: 'clock', x: 800, y: 420, size: 400, enter: { beat: 0, at: 0.2, how: 'pop' }, moves: [{ beat: 1, at: 0, dur: 1.1, x: 800, y: 250, size: 210 }] },
      { id: 'age', art: 'counter', text: '{n} billion years', from: 0, to: 13.8, x: 800, y: 480, size: 120, tint: 'sun', idle: 'still', enter: { beat: 1, at: 0.2, how: 'rise' } },
      { id: 'home', art: 'earth', x: 270, y: 640, size: 250, enter: { beat: 1, at: 0.45, how: 'left' } },
      { id: 'far-star', art: 'star', x: 1350, y: 640, size: 290, enter: { beat: 2, at: 0, how: 'right' } },
      { id: 'beam', art: 'arrow', x: 1190, y: 640, size: 90, from: -420, to: 0, tint: 'sun+1', idle: 'still', enter: { beat: 2, at: 0.35, how: 'none' } },
      { id: 'late', art: 'label', text: 'on its way', x: 980, y: 765, size: 74, tint: 'cool', enter: { beat: 2, at: 0.7, how: 'pop' } },
    ], [{ beat: 0, at: 0, dur: 0.05, x: 800, y: 430, zoom: 1.4 }, { beat: 1, at: 0, dur: 2.2, x: 800, y: 450, zoom: 1 }]),

    scene('s4', 'Space stretches', 'space', 41, 'push', 'Planets drift apart while a wave between them gets longer and dimmer.', [
      'And space itself is stretching. Light crossing it gets stretched too.',
      'The oldest light has faded to a hum of microwaves, 2.7 degrees above absolute zero.',
    ], [
      { id: 'left', art: 'earth', x: 620, y: 420, size: 260, moves: [{ beat: 0, at: 0.35, dur: 3, x: 260 }], enter: { beat: 0, at: 0, how: 'none' } },
      { id: 'right', art: 'saturn', x: 980, y: 420, size: 250, moves: [{ beat: 0, at: 0.35, dur: 3, x: 1340 }], enter: { beat: 0, at: 0, how: 'none' } },
      { id: 'ring-a', art: 'ring', x: 800, y: 420, size: 240, tint: 'sun', idle: 'still', moves: [{ beat: 0, at: 0.5, dur: 3, size: 760 }, { beat: 1, at: 0.05, dur: 2, size: 1500, opacity: 0.25 }], enter: { beat: 0, at: 0.2, how: 'none' } },
      { id: 'kelvin', art: 'counter', text: '{n} kelvin', from: 3000, to: 2.7, x: 800, y: 420, size: 130, tint: 'cool+1', idle: 'still', enter: { beat: 1, at: 0.25, how: 'pop' } },
      { id: 'hum', art: 'label', text: 'the oldest light there is', x: 800, y: 700, size: 70, enter: { beat: 1, at: 0.55, how: 'rise' } },
    ], [{ beat: 0, at: 0, dur: 0.05, x: 800, y: 430, zoom: 1.25 }, { beat: 0, at: 0.35, dur: 3, x: 800, y: 450, zoom: 1 }]),

    scene('s5', 'What the dark is', 'ice', 11, 'iris', 'Back on the hill. Same sky, different feeling.', [
      'So the dark between the stars is not empty.',
      'It is how we know the universe had a beginning.',
    ], [
      { id: 'stars', art: 'star', x: 800, y: 190, size: 62, depth: 0.3, copies: { n: 16, w: 1700, h: 330 }, enter: { beat: 0, at: 0, how: 'fade' } },
      { id: 'pines', art: 'pine', x: 250, y: 660, size: 330, depth: 0.75, idle: 'still', copies: { n: 4, w: 560, h: 40 }, enter: { beat: 0, at: 0, how: 'none' } },
      { id: 'watcher', art: 'critter', x: 700, y: 705, size: 230, idle: 'breathe', enter: { beat: 0, at: 0, how: 'none' } },
      { id: 'friend', art: 'critter', x: 900, y: 715, size: 200, tint: 'cool', idle: 'breathe', flip: true, enter: { beat: 0, at: 0.4, how: 'rise' } },
      { id: 'shooting', art: 'comet', x: 1900, y: -60, size: 150, depth: 0.5, idle: 'still', moves: [{ beat: 1, at: 0.05, dur: 2.6, x: -300, y: 420 }], enter: { beat: 1, at: 0, how: 'none' } },
      { id: 'line', art: 'label', text: 'it had a beginning', x: 800, y: 400, size: 92, tint: 'sun', idle: 'sway', enter: { beat: 1, at: 0.45, how: 'pop' } },
    ], [{ beat: 0, at: 0, dur: 0.05, x: 800, y: 560, zoom: 1.4 }, { beat: 0, at: 0.05, dur: 6, x: 800, y: 440, zoom: 1 }]),
  ],
};
