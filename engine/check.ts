import { contrast, inkOn, isPaint, paint } from './color.ts';
import { cameraAt, findRig, fromScreen, isSpecial, isText, poseActor, textPlace } from './draw.ts';
import { LIBRARY } from './library.ts';
import { sunAt, type Ctx } from './sets.ts';
import { beatStart, clamp, cueTime, hash, readingTime, sceneLength } from './time.ts';
import {
  ENTRANCES, GROUND, H, IDLES, SETS, TRANSITIONS, W,
  type Actor, type Beat, type CameraMove, type Cue, type Entrance, type Film, type Move, type Scene,
} from './types.ts';

/** Nothing a model or a browser sends is trusted: every field is coerced, clamped, or dropped here. */

type Raw = Record<string, unknown>;
const obj = (v: unknown): Raw => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Raw) : {});
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const text = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/[\u0000-\u0009\u000b-\u001f]/g, '').slice(0, max) : '');
const number = (v: unknown, d: number, lo: number, hi: number) => { const n = typeof v === 'number' ? v : Number.NaN; return Number.isFinite(n) ? clamp(n, lo, hi) : d; };
const oneOf = <T extends string>(v: unknown, all: readonly T[], d: T): T => (all.includes(v as T) ? (v as T) : d);
const slug = (v: unknown, d: string) => text(v, 48).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || d;

const cue = (v: Raw, beats: number): Cue => ({ beat: Math.round(number(v.beat, 0, 0, Math.max(0, beats - 1))), at: number(v.at, 0, 0, 1) });

/** Copies that would land in a heap are given room: a street needs a house-width for each house. */
function spread(art: string, rigs: Film['rigs'], size: number, n: number, w: number, h: number) {
  const rig = findRig({ rigs }, art), wide = size * (rig ? rig.w / rig.h : 1) * (RIGID.has(art) ? 1.06 : 0.7);
  if (h >= size * 0.4) return { n, w: Math.max(w, Math.min(1600, wide * 2)), h };
  const most = Math.max(2, Math.floor(3200 / wide));
  return { n: Math.min(n, most), w: Math.max(w, Math.min(n, most) * wide), h };
}

function toActor(v: unknown, i: number, beats: number, rigs: Film['rigs']): Actor | null {
  const a = obj(v);
  const art = text(a.art, 48);
  if (!isSpecial(art) && !findRig({ rigs }, art)) return null;
  const words = text(a.text, 160);
  if (art === 'label' && !words) return null;
  if (art === 'chart' && words.split(/[,;|\s]+/).map(Number.parseFloat).filter(Number.isFinite).length < 2) return null;
  const enter = obj(a.enter), exit = obj(a.exit), copies = obj(a.copies);
  const leaves = !!a.exit && number(exit.beat, -1, -1, 99) >= 0;
  const x = number(a.x, W / 2, -800, W + 800), y = number(a.y, H / 2, -600, H + 600);
  const size = number(a.size, 240, 16, 2400);
  const moves = list(a.moves).slice(0, 12).map((m): Move => {
    const r = obj(m);
    const opt = (k: string, lo: number, hi: number) => (typeof r[k] === 'number' && Number.isFinite(r[k]) ? clamp(r[k] as number, lo, hi) : null);
    return { ...cue(r, beats), dur: number(r.dur, 1, 0.1, 12), x: opt('x', -1600, W + 1600), y: opt('y', -1200, H + 1200), size: opt('size', 8, 4000), rot: opt('rot', -1080, 1080), opacity: opt('opacity', 0, 1) };
  });
  const tint = text(a.tint, 12);
  return {
    id: slug(a.id, `${art}-${i + 1}`), art, text: words || null, x, y, size,
    rot: number(a.rot, 0, -360, 360), depth: number(a.depth, 1, 0.05, 2), flip: a.flip === true,
    tint: tint && isPaint(tint) ? tint : null, idle: isText(art) ? 'still' : oneOf(a.idle, IDLES, 'still'),
    enter: { ...cue(enter, beats), how: oneOf<Entrance>(enter.how, ENTRANCES, 'pop') },
    exit: leaves ? { ...cue(exit, beats), how: oneOf<Entrance>(exit.how, ENTRANCES, 'fade') } : null,
    moves,
    copies: number(copies.n, 1, 1, 80) >= 2 ? spread(art, rigs, size, Math.round(number(copies.n, 1, 1, 80)), number(copies.w, 800, 1, 3200), number(copies.h, 400, 1, 2000)) : null,
    act: a.act && number(obj(a.act).beat, -1, -1, 99) >= 0 ? cue(obj(a.act), beats) : null,
    from: typeof a.from === 'number' && Number.isFinite(a.from) ? a.from : null,
    to: typeof a.to === 'number' && Number.isFinite(a.to) ? a.to : null,
  };
}

export function toBeats(v: unknown, old: Beat[] = []): Beat[] {
  return list(v).slice(0, 10).map((b, i): Beat => {
    const r = typeof b === 'string' ? { say: b } : obj(b);
    const say = text(r.say, 600).trim();
    const kept = old.find((o) => o.id === r.id) ?? old[i];
    // Narration keeps its real length for as long as the words stay the same.
    if (kept && kept.say === say) return { ...kept };
    return { id: kept?.id ?? `b${i + 1}-${(hash(say + i) % 9999).toString(36)}`, say, sec: readingTime(say) };
  });
}

/** Lays a model's (or a person's) staging over a scene. The narration is never touched here. */
export function stage(scene: Scene, v: unknown, rigs: Film['rigs']): Scene {
  const r = obj(v), n = scene.beats.length, seen = new Set<string>();
  const actors = r.actors === undefined ? scene.actors : list(r.actors).slice(0, 28).map((a, i) => toActor(a, i, n, rigs)).filter((a): a is Actor => !!a);
  const set = oneOf(r.set, SETS, scene.set);
  // On solid ground, people breathe and buildings do nothing at all.
  if (GROUND.includes(set)) for (const a of actors) if (a.depth > 0.5) {
    if (ALIVE.has(a.art) && (a.idle === 'float' || a.idle === 'still')) a.idle = 'breathe';
    else if (RIGID.has(a.art)) a.idle = 'still';
  }
  for (const a of actors) { let id = a.id; for (let k = 2; seen.has(id); k++) id = `${a.id}-${k}`; a.id = id; seen.add(id); }
  const camera = r.camera === undefined ? scene.camera : list(r.camera).slice(0, 10).map((c): CameraMove => {
    const m = obj(c);
    return { ...cue(m, n), dur: number(m.dur, 2, 0.05, 20), x: number(m.x, W / 2, 0, W), y: number(m.y, H / 2, 0, H), zoom: number(m.zoom, 1, 0.8, 4) };
  });
  return {
    ...scene, actors, camera,
    title: text(r.title, 80) || scene.title,
    intent: text(r.intent, 600) || scene.intent,
    set,
    seed: Math.round(number(r.seed, scene.seed, 0, 9999)),
    transition: oneOf(r.transition, TRANSITIONS, scene.transition),
  };
}

const ALIVE = new Set(['critter', 'cat', 'dino', 'robot']);
const RIGID = new Set(['house', 'tower', 'factory', 'car', 'volcano', 'windmill', 'telescope', 'door', 'mountain']);
const STANDS = new Set([...ALIVE, ...RIGID, 'tree', 'pine']);
/** Things that other things naturally sit in or on. */
const CARRIES = new Set(['cell', 'earth', 'moon', 'sun', 'saturn', 'blackhole', 'cloud', 'mountain', 'iceberg', 'tree', 'volcano', 'flask', 'boat', 'door', 'car']);
const HAS_SUN: Scene['set'][] = ['sky', 'city', 'desert'];
const LAND = new Set(['sun', 'moon', 'cloud', 'storm', 'house', 'tower', 'factory', 'tree', 'pine', 'car', 'mountain', 'windmill', 'fire', 'door']);
/** The most things that may ask to be looked at in one moment. */
const FEW = 4;

const FLAT = new Set(['ring', 'arrow', 'shadow', 'water']);
export const OPENS = new Set<string>(['door', 'fold', 'lift', 'fall']);

/** Problems a person would spot at once, found by arithmetic, so the critic can spend its look on taste. */
export function lint(g: Ctx, film: Pick<Film, 'rigs' | 'palette'>, scene: Scene): string[] {
  const out: string[] = [];
  if (!scene.actors.length) return ['The stage is empty. Add actors.'];
  type Box = { id: string; art: string; near?: boolean; many?: boolean; depth: number; l: number; r: number; t: number; b: number };
  const said = new Set<string>();
  /** The same fault in every beat is one fault. */
  const say = (s: string, key = s) => { if (!said.has(key)) { said.add(key); out.push(s); } };
  const area = (b: Box) => Math.max(1, (b.r - b.l) * (b.b - b.t));
  const shared = (a: Box, b: Box) => Math.max(0, Math.min(a.r, b.r) - Math.max(a.l, b.l)) * Math.max(0, Math.min(a.b, b.b) - Math.max(a.t, b.t));

  scene.beats.forEach((beat, i) => {
    const t = beatStart(scene, i) + beat.sec * 0.9, cam = cameraAt(scene, t), boxes: Box[] = [];
    for (const a of scene.actors) {
      const pose = poseActor(scene, a, t);
      if (pose.alpha < 0.3 || pose.sx < 0.3) continue;
      const rig = isSpecial(a.art) ? null : findRig(film, a.art);
      if (isText(a.art)) {
        const q = textPlace(g, scene, a, pose, cam, t);
        boxes.push({ id: a.id, art: a.art, depth: 50, l: q.x - q.w / 2, r: q.x + q.w / 2, t: q.y - q.h / 2, b: q.y + q.h / 2 });
        if (q.w > W - 60) say(`Text "${a.id}" is wider than the frame. Shorten it to five words or fewer, or use a smaller size.`);
        if (pose.size / Math.max(1, (a.text ?? '').split('\n').length) < 40) say(`Text "${a.id}" is too small to read (size ${Math.round(a.size)}). Use at least 60.`);
        continue;
      }
      const z = 1 + (cam.zoom - 1) * Math.min(1.6, a.depth);
      const w = (a.copies?.w ?? pose.size * (rig ? rig.w / rig.h : 1)) * z, h = (a.copies?.h ?? pose.size) * z;
      const x = (pose.x - W / 2 - (cam.x - W / 2) * a.depth) * z + W / 2, y = (pose.y - H / 2 - (cam.y - H / 2) * a.depth) * z + H / 2;
      boxes.push({ id: a.id, art: a.art, near: a.depth > 1.15, many: !!a.copies, depth: a.depth, l: x - w / 2, r: x + w / 2, t: y - h / 2, b: y + h / 2 });
      if (STANDS.has(a.art) && Math.abs(((pose.rot % 360) + 540) % 360 - 180) > 120) say(`"${a.id}" is upside down. Set rot to 0.`);
      const feet = pose.y + pose.size / 2;
      if (GROUND.includes(scene.set) && STANDS.has(a.art) && !a.copies && a.depth > 0.8 && feet < 640) say(`"${a.id}" is floating: its feet are at y ${Math.round(feet)} and the ground is at 800. Set y to ${Math.round(800 - pose.size / 2)}, or put something under it.`);
    }
    if (!boxes.some((b) => b.r > 80 && b.l < W - 80 && b.b > 60 && b.t < H - 60)) say(`Beat ${i} has nothing on screen.`);
    const words = boxes.filter((b) => isText(b.art));
    // A subject the size of a crumb, or one lonely thing in the middle, reads as unfinished.
    const solid = boxes.filter((b) => !isText(b.art) && !FLAT.has(b.art)), high = (b: Box) => Math.min(b.b, H) - Math.max(b.t, 0);
    const tallest = Math.max(0, ...solid.map(high));
    if (solid.length && tallest < 230) say(`In beat ${i} the biggest thing is only ${Math.round(tallest)} tall on screen. Make the subject 380 to 560.`, 'crumb');
    // One arrival, move or slow push is enough for a beat. A long one may have two.
    const cues = scene.actors.filter((a) => a.depth > 0.6 && a.art !== 'shadow').flatMap((a) => [a.enter, a.exit, a.act, ...a.moves]).filter((c): c is Cue & { how?: string } => !!c && c.beat === i && (c as { how?: string }).how !== 'none');
    const news = cues.length + scene.camera.filter((c) => c.beat === i).length, due = beat.sec > 11 ? 2 : 1, most = Math.max(3, Math.ceil(beat.sec / 2)) + (i ? 0 : 2);
    if (news < due) say(`Beat ${i} lasts ${beat.sec.toFixed(0)}s and nothing happens in it. Give it one arrival, one move or one slow push of the camera.`);
    if (cues.length > most) say(`Beat ${i} has ${cues.length} arrivals, exits and moves in ${beat.sec.toFixed(0)}s, which is too busy to follow. Keep the two its words need and delete the rest.`);
    const when = cues.map((c) => cueTime(scene, c)).filter((c) => i || c > 0.6).sort((a, b) => a - b);
    if (when.some((c, k) => k > 1 && c - when[k - 2] < 0.4)) say(`In beat ${i} three things start at the same moment. Let one happen, then the next.`, 'together');

    // Few things, standing apart, with nothing in front of them.
    const main = solid.filter((b) => !b.near && !b.many && b.depth >= 0.8), front = solid.filter((b) => b.near && !b.many);
    if (main.length > FEW) say(`Beat ${i} has ${main.length} things competing for attention: ${main.map((b) => b.id).join(', ')}. Keep the one it is about and at most two others. Delete the rest or give them an exit.`, 'crowd');
    for (let p = 0; p < main.length; p++) for (let q = p + 1; q < main.length; q++) {
      const [under, over] = main[p].depth <= main[q].depth ? [main[p], main[q]] : [main[q], main[p]], both = shared(under, over);
      if (CARRIES.has(under.art) ? both / area(under) > 0.6 && under.art !== 'cell' : both / area(under) > 0.4 || (both / area(over) > 0.6 && both / area(under) > 0.14)) say(`"${over.id}" sits on top of "${under.id}" in beat ${i}. Stand them side by side with a gap, or let "${under.id}" leave first. If the words say they touch, let only their edges meet.`, `stack ${over.id} ${under.id}`);
    }
    for (const f of front) for (const b of main) if (shared(f, b) / area(b) > 0.25) say(`"${f.id}" is in front and hides "${b.id}" in beat ${i}. Delete "${f.id}".`, `front ${f.id}`);
    for (const w of words) {
      const hit = [...main, ...front].find((b) => !CARRIES.has(b.art) && shared(w, b) / area(w) > 0.4) ?? main.find((b) => shared(w, b) / area(w) > 0.75);
      if (!hit) continue;
      const a = scene.actors.find((x) => x.id === w.id)!, wide = (w.r - w.l) / 2 + 40, tall = (w.b - w.t) / 2 + 34, spots: [number, number][] = [];
      for (let y = tall; y <= H - tall; y += 40) for (let x = wide; x <= W - wide; x += 60) {
        const spot = { ...w, l: x - wide + 10, r: x + wide - 10, t: y - tall + 14, b: y + tall - 14 };
        if (![...main, ...front, ...words.filter((o) => o !== w)].some((b) => shared(spot, b) > 0)) spots.push([x, y]);
      }
      const near = spots.sort((p, q) => Math.hypot(p[0] - (w.l + w.r) / 2, p[1] - (w.t + w.b) / 2) - Math.hypot(q[0] - (w.l + w.r) / 2, q[1] - (w.t + w.b) / 2))[0], to = near && fromScreen(cam, a.depth, near[0], near[1]);
      say(`The words "${w.id}" cover "${hit.id}" in beat ${i}. ${to ? `There is clear space at x ${Math.round(to.x)}, y ${Math.round(to.y)}.` : 'There is no clear space, so take something away.'}`, `words ${w.id}`);
    }
    const sun = sunAt(scene.set, scene.seed);
    if (sun) for (const b of main) if (!CARRIES.has(b.art) && b.b - b.t < 330 && b.l < sun[0] + 60 && b.r > sun[0] - 60 && b.t < sun[1] + 60 && b.b > sun[1] - 60) say(`"${b.id}" is on top of the sun in this set, at x ${Math.round(sun[0])}, y ${sun[1]}. Move it well to one side.`, `sun ${b.id}`);
    if (words.length > 2) say(`Beat ${i} has ${words.length} pieces of text on screen. One is enough: let the last one leave before the next arrives.`, 'words');
    for (const b of boxes) if (!isText(b.art) && b.art !== 'ring' && b.art !== 'arrow' && !b.near) { // a subject mostly out of shot. Foreground pieces are meant to be cropped.
      const seen = Math.max(0, Math.min(b.r, W) - Math.max(b.l, 0)) * Math.max(0, Math.min(b.b, H) - Math.max(b.t, 0)), all = (b.r - b.l) * (b.b - b.t);
      if (all > 0 && all < W * H && seen > 0 && seen / all < 0.45) say(`"${b.id}" is mostly out of shot during beat ${i}. Move it or ease the camera.`);
    }
    for (let p = 0; p < words.length; p++) for (let q = p + 1; q < words.length; q++) {
      const [A, B] = [words[p], words[q]];
      if (Math.min(A.r, B.r) - Math.max(A.l, B.l) > 12 && Math.min(A.b, B.b) - Math.max(A.t, B.t) > 8) say(`Text "${A.id}" and "${B.id}" overlap during beat ${i}.`);
    }
  });
  if (scene.camera.filter((c) => c.dur > 0.1).length > Math.max(2, scene.beats.length - 1)) say('The camera moves too often. One slow push in the whole scene is plenty.');
  const spins = scene.actors.filter((a) => a.idle === 'spin' && a.depth > 0.6);
  if (spins.length > 1) say(`${spins.map((a) => `"${a.id}"`).join(' and ')} all spin. Let one spin at most and set the others to still.`);
  for (const a of scene.actors) {
    if (a.art === 'sun' && HAS_SUN.includes(scene.set) && !a.copies) say(`The ${scene.set} set already has a sun. Delete "${a.id}".`);
    if (scene.set === 'ocean' && LAND.has(a.art)) say(`This set is under water, so "${a.id}" cannot be here. Delete it.`);
    if (a.act && !(findRig(film, a.art)?.parts.some((p) => OPENS.has(p.motion)))) say(`"${a.id}" is told to open but has no part that opens. Use the art "door", or set act.beat to -1.`);
    if (a.art === 'label') { const bg = paint(film.palette, a.tint ?? 'paper'); if (contrast(bg, inkOn(film.palette, bg)) < 3) say(`Label "${a.id}" has weak contrast. Use tint "paper" or "sun".`); }
    if (cueTime(scene, a.enter) > sceneLength(scene) - 0.8) say(`"${a.id}" arrives too late to be seen.`);
  }
  return out;
}

export const knownArt = (film: Pick<Film, 'rigs'>) => [...film.rigs.map((r) => r.id), ...LIBRARY];
