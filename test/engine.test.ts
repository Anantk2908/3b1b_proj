import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lint, OPENS, stage } from '../engine/check.ts';
import { copiesOf, drawScene, poseActor, textPlace } from '../engine/draw.ts';
import { isPaint, paint, PALETTES } from '../engine/color.ts';
import { LIBRARY, libraryRig, readTopic } from '../engine/library.ts';
import { SAMPLE } from '../engine/sample.ts';
import { sunAt } from '../engine/sets.ts';
import { parseRig } from '../engine/svg.ts';
import { filmLength, sceneAt, sceneLength, spring } from '../engine/time.ts';
import type { Actor } from '../engine/types.ts';
import { rightPlace } from '../server/crew.ts';
import { stills, surface } from '../server/stills.ts';

test('every library cut-out parses and uses only palette colours', () => {
  for (const id of LIBRARY) {
    const rig = libraryRig(id);
    assert.ok(rig && rig.parts.length, id);
    for (const s of rig.parts.flatMap((p) => p.shapes)) for (const c of [s.fill, s.stroke]) if (c) assert.ok(isPaint(c), `${id}: ${c}`);
  }
});

test('typing finds cut-outs, sets, and signs for words it does not know', () => {
  const read = (t: string) => readTopic(t).map((m) => m.rig ?? m.set ?? `sign:${m.word}`);
  assert.deepEqual(read('Why do volcanoes erupt?'), ['volcano', 'volcano']);
  assert.deepEqual(read('how whales sleep'), ['whale', 'brain']);
  assert.deepEqual(read('what is bureaucracy'), ['sign:bureaucracy']);
  assert.deepEqual(read('why is the'), []);
  assert.deepEqual(read(''), []);
});

test('svg parsing flattens transforms and gradients and ignores the rest', () => {
  const rig = parseRig('<svg viewBox="10 10 100 100"><defs><linearGradient id="g"><stop stop-color="hot"/></linearGradient></defs><g transform="translate(10 0)"><rect x="0" y="0" width="10" height="10" fill="url(#g)"/></g><path d="M0 0L1 1url(x)" fill="hot"/><text>hi</text></svg>', 'x', 'X')!;
  const shapes = rig.parts.flatMap((p) => p.shapes);
  assert.equal(shapes.length, 1);
  assert.equal(shapes[0].fill, 'hot');
  assert.deepEqual(shapes[0].m, [1, 0, 0, 1, 0, -10]);
  assert.equal(parseRig('no drawing here', 'x', 'X'), null);
});

test('colour steps go darker and lighter', () => {
  const p = PALETTES.picturebook, sum = (h: string) => [1, 3, 5].reduce((n, i) => n + parseInt(h.slice(i, i + 2), 16), 0);
  assert.ok(sum(paint(p, 'hot-2')) < sum(p.hot) && sum(paint(p, 'hot+2')) > sum(p.hot));
  assert.equal(paint(p, 'javascript:1'), p.ink);
});

test('time: springs settle, scenes tile the film', () => {
  assert.equal(spring(0), 0);
  assert.ok(Math.abs(spring(4) - 1) < 1e-3);
  assert.ok(Math.max(...Array.from({ length: 100 }, (_, i) => spring(i / 50))) > 1.02, 'it overshoots');
  assert.equal(sceneAt(SAMPLE, 0).index, 0);
  assert.equal(sceneAt(SAMPLE, sceneLength(SAMPLE.scenes[0]) + 0.01).index, 1);
  assert.equal(sceneAt(SAMPLE, filmLength(SAMPLE) + 99).index, SAMPLE.scenes.length - 1);
});

test('the sample film is clean, and frames are repeatable', async () => {
  const { g } = surface(8, 8);
  for (const s of SAMPLE.scenes) assert.deepEqual(lint(g, SAMPLE, s), [], s.title);
  const [a, b] = [await stills(SAMPLE, SAMPLE.scenes[1], 320), await stills(SAMPLE, SAMPLE.scenes[1], 320)];
  assert.ok(a.every((f, i) => f.equals(b[i])));
});

test('junk staging never throws and never gets through', () => {
  for (const junk of [null, 7, 'x', [], { actors: 'no' }, { actors: [null, { art: 'whale', x: 'NaN', size: Infinity, enter: 3, moves: [{ beat: 1e9 }] }], camera: [{}] }]) {
    const s = stage(SAMPLE.scenes[0], junk, []);
    for (const a of s.actors) assert.ok([a.x, a.y, a.size, a.rot, a.depth].every(Number.isFinite) && a.enter.beat < s.beats.length);
  }
});

test('words stay in frame wherever the camera goes', () => {
  const { g } = surface(8, 8), base = SAMPLE.scenes[0], a = { ...base.actors.at(-1)!, enter: { beat: 0, at: 0, how: 'pop' as const } };
  for (const [x, y] of [[1590, 20], [-300, 880], [800, 450]]) for (const zoom of [0.8, 1, 3]) for (const cx of [0, 1600]) {
    const actor = { ...a, x, y }, q = textPlace(g, base, actor, poseActor(base, actor, 4), { x: cx, y: 450, zoom }, 4);
    assert.ok(q.x - q.w / 2 >= 0 && q.x + q.w / 2 <= 1600 && q.y - q.h / 2 >= 0 && q.y + q.h / 2 <= 900, JSON.stringify({ x, y, zoom, cx, q }));
  }
});

test('someone standing on nothing is noticed', () => {
  const { g } = surface(8, 8), s = SAMPLE.scenes[0], up = { ...s, actors: s.actors.map((a) => (a.id === 'watcher' ? { ...a, y: 300 } : a)) };
  assert.match(lint(g, SAMPLE, up).join(), /"watcher" is floating.*Set y to 685/);
});

test('a crumb of a subject and a beat where nothing happens are noticed, and empty space is not', () => {
  const { g } = surface(8, 8), base = SAMPLE.scenes[0], one = { ...base.actors.find((a) => a.id === 'watcher')!, x: 800, moves: [], exit: null, enter: { beat: 0, at: 0, how: 'none' as const } };
  const bare = { ...base, set: 'plain' as const, camera: [], actors: [{ ...one, size: 90, y: 450 }] }, said = lint(g, SAMPLE, bare).join('\n');
  assert.match(said, /biggest thing is only \d+ tall/);
  assert.match(said, /Beat 1 lasts \d+s and nothing happens in it/);
  assert.doesNotMatch(said, /empty|Add/);
});

/** A stage of one six-second beat on solid ground. */
const put = (id: string, art: string, x: number, size: number, more: Partial<Actor> = {}): Actor => ({ id, art, x, y: 800 - size / 2, size, rot: 0, depth: 1, idle: 'still', enter: { beat: 0, at: 0, how: 'none' }, moves: [], ...more });
const scene = (actors: Actor[], set: 'sky' | 'ocean' = 'sky') => ({ ...SAMPLE.scenes[0], set, camera: [], actors, beats: [{ id: 'a', say: 'The door swings open.', sec: 6 }] });
const faults = (actors: Actor[], set?: 'sky' | 'ocean') => lint(surface(8, 8).g, SAMPLE, scene(actors, set)).join('\n');
const opening = { act: { beat: 0, at: 0.4 } };

test('a calm scene passes: one door that opens, one person looking', () => {
  assert.equal(faults([put('door', 'door', 560, 480, opening), put('person', 'critter', 1060, 280)]), '');
});

test('the ways a scene gets busy are noticed, and the advice is to take things away', () => {
  const door = put('door', 'door', 560, 480, opening), crowd = [0, 1, 2, 3, 4].map((i) => put(`p${i}`, 'critter', 200 + i * 300, 280));
  assert.match(faults([put('book', 'book', 700, 400, opening), put('gear', 'gear', 700, 230)]), /"gear" sits on top of "book"/);
  assert.match(faults([door, put('robot', 'robot', 1100, 300), put('big', 'gear', 1100, 420, { depth: 1.4 })]), /"big" is in front and hides "robot".*Delete "big"/);
  assert.match(faults([...crowd, door]), /things competing for attention.*Delete/);
  assert.match(faults([door, ...crowd.slice(0, 1).map((a) => ({ ...a, moves: [0.1, 0.25, 0.4, 0.55, 0.7, 0.85].map((at) => ({ beat: 0, at, dur: 0.5, x: a.x + at * 9 })) }))]), /too busy to follow/);
  assert.match(faults([door, put('robot', 'robot', 1100, 300, { rot: 180 })]), /"robot" is upside down/);
  assert.match(faults([put('robot', 'robot', 800, 420, { moves: [{ beat: 0, at: 0.3, dur: 1, x: 820 }] }), put('name', 'label', 800, 90, { y: 590, text: 'a robot' })]), /words "name" cover "robot".*clear space at x \d+, y \d+/);
  assert.match(faults([door, put('sun', 'sun', 1300, 200, { y: 200 })]), /already has a sun/);
  assert.match(faults([put('home', 'house', 800, 400, opening)], 'ocean'), /under water, so "home" cannot be here/);
  assert.match(faults([put('home', 'house', 800, 400, opening)]), /"home" is told to open but has no part that opens/);
});

test('a door stays shut until it is told to open, then stays open', () => {
  const shot = (t: number, act: boolean) => { const { canvas, g } = surface(320, 180); g.scale(0.2, 0.2); drawScene(g, SAMPLE, { ...scene([put('door', 'door', 800, 480, act ? opening : {})]), set: 'plain' }, t); return Buffer.from((canvas as unknown as { getContext: (k: '2d') => CanvasRenderingContext2D }).getContext('2d').getImageData(140, 70, 40, 90).data); };
  assert.ok(shot(1, true).equals(shot(1, false)), 'shut before its moment');
  assert.ok(!shot(5, true).equals(shot(5, false)), 'open after it');
  assert.ok(libraryRig('door')!.parts.some((p) => OPENS.has(p.motion)));
});

test('a dark card painted behind a prop is dropped, and a real board is not', () => {
  const draw = (first: string) => parseRig(`<svg viewBox="0 0 240 240">${first}<circle cx="120" cy="120" r="60" fill="hot"/></svg>`, 'x', 'X')!.parts.flatMap((p) => p.shapes).length;
  assert.equal(draw('<rect width="240" height="240" fill="night"/>'), 1);
  assert.equal(draw('<rect width="240" height="240" fill="paper"/>'), 2);
  assert.equal(draw('<rect x="20" y="20" width="200" height="200" fill="night"/>'), 2);
});

test('words hold still, and people on solid ground do not float', () => {
  const s = stage(scene([]), { actors: [{ ...put('w', 'label', 800, 80), text: 'hello', idle: 'sway' }, { ...put('c', 'critter', 500, 300), idle: 'float' }, { ...put('h', 'house', 1100, 300), idle: 'breathe' }] }, []);
  assert.deepEqual(s.actors.map((a) => a.idle), ['still', 'breathe', 'still']);
  const word = { ...s.actors[0], idle: 'sway' as const }, at = (t: number) => { const { x, y, rot, sx } = poseActor(s, word, t); return [x, y, rot, sx]; };
  assert.deepEqual(at(3), at(4.3));
});

test('a street is a row of houses, not a heap, and they all stand on the ground', () => {
  const [row] = stage(scene([]), { actors: [{ ...put('street', 'house', 800, 300), copies: { n: 6, w: 0, h: 0 } }] }, []).actors, spots = copiesOf(row), wide = 300 * (libraryRig('house')!.w / libraryRig('house')!.h);
  for (let i = 1; i < spots.length; i++) assert.ok(spots[i].dx - spots[i - 1].dx > wide * 0.75, 'apart');
  for (const c of spots) assert.ok(Math.abs(c.dy + (300 * c.k) / 2 - 150) < 2, 'feet on one line');
});

test('a chart draws itself, and one without numbers is dropped', () => {
  const s = stage(scene([]), { actors: [{ ...put('drift', 'chart', 800, 400), text: '3, 5, 2, 8', from: 1 }, { ...put('none', 'chart', 800, 400), text: 'going up' }] }, []);
  assert.deepEqual(s.actors.map((a) => a.id), ['drift']);
  const ink = (t: number) => { const { canvas, g } = surface(320, 180); g.scale(0.2, 0.2); drawScene(g, SAMPLE, { ...scene(s.actors), set: 'plain' }, t); return Buffer.from((canvas as unknown as { getContext: (k: '2d') => CanvasRenderingContext2D }).getContext('2d').getImageData(180, 60, 50, 110).data); };
  assert.ok(!ink(0.6).equals(ink(4)), 'the right half fills in later');
});

test('nothing is parked on top of the painted sun', () => {
  const [x, y] = sunAt('sky', SAMPLE.scenes[0].seed)!;
  assert.match(faults([put('bulb', 'bulb', x, 180, { y }), put('door', 'door', 700, 480, opening)]), /"bulb" is on top of the sun/);
});

test('a tide is not set under water, and a night has no sun', () => {
  const s = (say: string) => ({ title: '', intent: '', beats: [{ id: 'a', say, sec: 4 }] });
  assert.equal(rightPlace('ocean', s('So the beach keeps a tide a third as big.')), 'shore');
  assert.equal(rightPlace('ocean', s('The corals wait for the tide in the dark.')), 'ocean');
  assert.equal(rightPlace('sky', s('You are standing in a field tonight.')), 'night');
  assert.equal(rightPlace('sky', s('A street of numbered houses.')), 'sky');
});
