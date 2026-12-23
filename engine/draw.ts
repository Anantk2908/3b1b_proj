import { inkOn, paint } from './color.ts';
import { libraryRig } from './library.ts';
import { AIR, setLayers, type Ctx } from './sets.ts';
import { CROSS, beatStart, clamp, cueTime, glide, hash, lerp, rng, sceneAt, sceneLength, smooth, spring } from './time.ts';
import { GROUND, H, SPECIALS, W, type Actor, type Entrance, type Film, type Palette, type Part, type Rig, type Scene, type Shape, type Token } from './types.ts';

export type Camera = { x: number; y: number; zoom: number };
export const FONT = '"Gabarito Variable", Gabarito, "Trebuchet MS", sans-serif';
const TAU = Math.PI * 2;

/* ---------- rigs ---------- */

type PathMaker = new (d: string) => Path2D;
let Maker: PathMaker | undefined = (globalThis as { Path2D?: PathMaker }).Path2D;
/** The server has no Path2D of its own, so it hands one in. */
export const usePath2D = (p: PathMaker) => { Maker = p; };

const paths = new WeakMap<Shape, Path2D>();
function pathOf(s: Shape): Path2D {
  let p = paths.get(s);
  if (!p) paths.set(s, (p = new Maker!(s.d)));
  return p;
}

export function findRig(film: Pick<Film, 'rigs'> | null, art: string): Rig | undefined {
  return film?.rigs.find((r) => r.id === art) ?? libraryRig(art);
}

const base = (v: string) => v.replace(/[+-]\d$/, '');
const mains = new WeakMap<Rig, string>();
/** The colour a rig is mostly made of, which is what a tint replaces. */
function mainColour(rig: Rig): string {
  let m = mains.get(rig);
  if (!m) {
    const n = new Map<string, number>();
    for (const part of rig.parts) for (const s of part.shapes) if (s.fill) n.set(base(s.fill), (n.get(base(s.fill)) ?? 0) + s.d.length);
    m = [...n].filter(([c]) => c !== 'ink' && c !== 'paper').sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'hot';
    mains.set(rig, m);
  }
  return m;
}

/** `open` runs from 0 to 1 once, for the parts that open. Everything else loops on `t`. Loops are kept small: they are breathing, not events. */
function posePart(g: Ctx, part: Part, t: number, w: number, h: number, open: number) {
  const [px, py] = part.pivot;
  const k = hash(part.id) % 100 / 16;
  let rot = 0, sx = 1, sy = 1, dy = 0;
  switch (part.motion) {
    case 'sway': rot = 0.055 * Math.sin(t * 1.4 + k); break;
    case 'flap': rot = 0.14 * Math.sin(t * 2.8 + k); break;
    case 'spin': rot = t * 0.3; break;
    case 'bob': dy = h * 0.012 * Math.sin(t * 1.5 + k); break;
    case 'pulse': sx = sy = 1 + 0.02 * Math.sin(t * 1.8 + k); break;
    case 'flicker': sy = 1 + 0.09 * Math.sin(t * 13 + k) + 0.05 * Math.sin(t * 21 + k * 2); sx = 1 + 0.03 * Math.sin(t * 17 + k); break;
    case 'blink': { const c = (((t + k) % 3.7) + 3.7) % 3.7; sy = c < 0.16 ? Math.max(0.08, Math.abs(c - 0.08) / 0.08) : 1; break; }
  }
  if (open > 0) switch (part.motion) {
    // Swings towards us on its hinge: it narrows, and the far edge drops a little.
    case 'door': g.translate(px, py); g.transform(1 - 0.74 * open, (px < w / 2 ? 0.12 : -0.12) * open, 0, 1, 0, 0); g.translate(-px, -py); return;
    case 'fold': sy = 1 - 1.85 * open; break;
    case 'lift': dy = -h * 0.24 * open; rot = 0.3 * open; break;
    case 'fall': dy = h * 0.5 * open * open; rot = 0.5 * open; g.globalAlpha *= 1 - open; break;
  }
  if (!rot && sx === 1 && sy === 1 && !dy) return;
  g.translate(px, py + dy); g.rotate(rot); g.scale(sx, sy); g.translate(-px, -py);
}

/** Draws a rig centred on 0,0 at the given height. */
export function drawRig(g: Ctx, rig: Rig, pal: Palette, height: number, t: number, tint?: string | null, open = 0) {
  const s = height / rig.h;
  const swap = tint ? mainColour(rig) : null;
  // The darkest tints mean a silhouette, and a silhouette has no eyes, no shine and no second colour.
  const flat = tint && /^(night|ink)/.test(tint) ? paint(pal, tint) : null;
  const col = (v: string) => flat ?? paint(pal, swap && base(v) === swap ? base(tint!) + v.slice(base(v).length) : v);
  g.save();
  g.scale(s, s);
  g.translate(-rig.w / 2, -rig.h / 2);
  g.lineCap = 'round'; g.lineJoin = 'round';
  const alpha = g.globalAlpha;
  for (const part of rig.parts) {
    g.save();
    g.globalAlpha = alpha;
    posePart(g, part, t, rig.w, rig.h, open);
    const seen = g.globalAlpha;
    for (const sh of part.shapes) {
      const p = pathOf(sh);
      g.globalAlpha = seen * (sh.o ?? 1);
      if (sh.m) { g.save(); g.transform(...sh.m); }
      if (sh.fill) { g.fillStyle = col(sh.fill); g.fill(p, sh.evenodd ? 'evenodd' : 'nonzero'); }
      if (sh.stroke) { g.strokeStyle = col(sh.stroke); g.lineWidth = sh.sw ?? 1; g.stroke(p); }
      if (sh.m) g.restore();
    }
    g.restore();
  }
  g.restore();
}

/* ---------- actors ---------- */

type Pose = { x: number; y: number; size: number; rot: number; alpha: number; sx: number; sy: number; age: number };

function entrance(how: Entrance, age: number, size: number): Partial<Pose> {
  if (how === 'none') return age < 0 ? { alpha: 0 } : {};
  if (age <= 0) return { alpha: 0 };
  // Settles once. A bounce on every arrival is most of what makes a scene feel restless.
  const s = spring(age, 130, 18), g = glide(age / 0.9), a = smooth(age / 0.25);
  switch (how) {
    case 'pop': return { sx: s, sy: s, rot: (1 - s) * -4, alpha: a };
    case 'grow': return { sx: spring(age, 110, 18), sy: s, alpha: a };
    case 'rise': return { y: (1 - s) * (size * 0.5 + 260), sy: 1 + (1 - g) * 0.15, alpha: a };
    case 'drop': return { y: -(1 - s) * (size * 0.5 + 620), rot: (1 - s) * 3, alpha: a };
    case 'left': return { x: -(1 - s) * 900, rot: (1 - s) * -3, alpha: a };
    case 'right': return { x: (1 - s) * 900, rot: (1 - s) * 3, alpha: a };
    default: return { alpha: smooth(age / 0.6) };
  }
}

export function poseActor(scene: Scene, a: Actor, t: number, lag = 0): Pose {
  const start = cueTime(scene, a.enter) + lag;
  const age = t - start;
  const pose: Pose = { x: a.x, y: a.y, size: a.size, rot: a.rot, alpha: 1, sx: 1, sy: 1, age };
  const moves = a.moves.map((m) => ({ m, at: cueTime(scene, m) })).sort((p, q) => p.at - q.at);
  for (const { m, at } of moves) {
    if (t <= at) break;
    const k = glide((t - at) / Math.max(0.1, m.dur));
    if (m.x != null) pose.x = lerp(pose.x, m.x, k);
    if (m.y != null) pose.y = lerp(pose.y, m.y, k);
    if (m.size != null) pose.size = lerp(pose.size, m.size, k);
    if (m.rot != null) pose.rot = lerp(pose.rot, m.rot, k);
    if (m.opacity != null) pose.alpha = lerp(pose.alpha, m.opacity, k);
  }
  const add = (e: Partial<Pose>) => {
    pose.x += e.x ?? 0; pose.y += e.y ?? 0; pose.rot += e.rot ?? 0;
    pose.sx *= e.sx ?? 1; pose.sy *= e.sy ?? 1; pose.alpha *= e.alpha ?? 1;
  };
  add(entrance(a.enter.how, age, a.size));
  if (a.exit) {
    const left = t - cueTime(scene, a.exit);
    if (left > 0) {
      const k = clamp(left / 0.45), how = a.exit.how;
      if (how === 'none') pose.alpha = 0;
      else if (how === 'fade') pose.alpha *= 1 - smooth(k);
      else if (how === 'pop' || how === 'grow') add({ sx: 1 - k * k, sy: 1 - k * k, alpha: k >= 1 ? 0 : 1 });
      else add({ x: how === 'left' ? -1200 * k * k : how === 'right' ? 1200 * k * k : 0, y: how === 'rise' ? -1000 * k * k : how === 'drop' ? 1000 * k * k : 0, alpha: k >= 1 ? 0 : 1 });
    }
  }
  const h = (hash(a.id) % 100) / 14 + lag * 5;
  if (isText(a.art)) return { ...pose, rot: a.rot }; // Words are for reading, so they hold still.
  if (a.idle === 'float') { pose.y += Math.min(9, a.size * 0.018) * Math.sin(t * 1.1 + h); pose.rot += 0.8 * Math.sin(t * 0.8 + h); }
  else if (a.idle === 'sway') pose.rot += 1.6 * Math.sin(t * 1.2 + h);
  else if (a.idle === 'breathe') { const b = 0.012 * Math.sin(t * 1.8 + h); pose.sx *= 1 - b; pose.sy *= 1 + b; }
  else if (a.idle === 'spin') pose.rot += t * 9;
  return pose;
}

export const isText = (art: string) => art === 'label' || art === 'counter';

const number = (n: number, whole: boolean) =>
  n >= 1e15 ? n.toExponential(1) : n.toLocaleString('en-US', whole ? { maximumFractionDigits: 0 } : { minimumFractionDigits: 1, maximumFractionDigits: 1 });

export function actorText(scene: Scene, a: Actor, t: number): string {
  if (a.art !== 'counter') return a.text ?? '';
  const [from, to] = [a.from ?? 0, a.to ?? 100];
  const k = glide((t - cueTime(scene, a.enter) - 0.15) / 1.8);
  const n = number(lerp(from, to, k), Number.isInteger(from) && Number.isInteger(to));
  return a.text?.includes('{n}') ? a.text.replace('{n}', n) : `${n}${a.text ? ' ' + a.text : ''}`;
}

export function textBox(g: Ctx, text: string, size: number): { w: number; h: number; lines: string[]; px: number } {
  const lines = text.split('\n').slice(0, 3);
  const px = size / Math.max(1, lines.length) / 1.12;
  g.font = `700 ${px}px ${FONT}`;
  const w = Math.max(1, ...lines.map((l) => g.measureText(l).width));
  return { w: w + px * 1.1, h: size + px * 0.5, lines, px };
}

/**
 * Words follow the thing they label, but the camera never enlarges them or carries them out of frame.
 * Returns their centre on screen.
 */
export function textPlace(g: Ctx, scene: Scene, a: Actor, pose: Pose, cam: Camera, t: number) {
  const box = textBox(g, actorText(scene, a, t), pose.size), o = fromScreen(cam, a.depth, 0, 0), z = 1 + (cam.zoom - 1) * Math.min(1.6, a.depth);
  const x = (pose.x - o.x) * z, y = (pose.y - o.y) * z, mx = box.w / 2 + 40, my = box.h / 2 + 34;
  // Entrances and exits may start outside the frame. Only the resting place is held inside it.
  const rest = pose.age > 0.9 && pose.alpha > 0.98 && Math.abs(a.y - pose.y) < 900 ? 1 : smooth(pose.age / 0.9);
  const inX = mx * 2 > W ? W / 2 : clamp(x, mx, W - mx), inY = clamp(y, my, H - my);
  return { x: lerp(x, inX, rest), y: lerp(y, inY, rest), w: box.w, h: box.h };
}

function drawSpecial(g: Ctx, scene: Scene, a: Actor, pal: Palette, pose: Pose, t: number) {
  const tint = paint(pal, a.tint ?? (a.art === 'water' ? 'cool-1' : undefined), isText(a.art) ? 'paper' : 'sun');
  if (isText(a.art)) {
    const { w, h, lines, px } = textBox(g, actorText(scene, a, t), pose.size);
    const plate = a.art === 'label';
    if (plate) { // a card, with its cut edge showing underneath
      g.fillStyle = paint(pal, 'ink'); g.globalAlpha *= 0.28; g.beginPath(); g.roundRect(-w / 2, -h / 2 + px * 0.14, w, h, px * 0.34); g.fill(); g.globalAlpha /= 0.28;
      g.fillStyle = tint; g.beginPath(); g.roundRect(-w / 2, -h / 2, w, h, px * 0.34); g.fill();
    }
    g.textAlign = 'center'; g.textBaseline = 'middle';
    // Without a card behind them the words could land on anything, so they bring their own edge.
    if (!plate) { g.strokeStyle = inkOn(pal, tint); g.lineWidth = px * 0.2; g.lineJoin = 'round'; }
    g.fillStyle = plate ? inkOn(pal, tint) : tint;
    const at = (i: number) => (i - (lines.length - 1) / 2) * px * 1.12 + px * 0.04;
    if (!plate) lines.forEach((l, i) => g.strokeText(l, 0, at(i)));
    lines.forEach((l, i) => g.fillText(l, 0, at(i)));
    return;
  }
  if (a.art === 'shadow') { // lies on the ground, so it is wide and flat
    g.fillStyle = paint(pal, 'ink'); g.globalAlpha *= 0.3;
    g.beginPath(); g.ellipse(0, 0, (a.from || pose.size * 5) / 2, pose.size / 2, 0, 0, TAU); g.fill();
    return;
  }
  if (a.art === 'water') { // a sheet across the whole stage, its surface at y
    const top = (x: number) => 5 * Math.sin(x / 120 + t * 0.7) + 3 * Math.sin(x / 47 - t * 0.5);
    for (const [c, o, dy] of [[tint, 0.86, 0], ['cool+2', 0.9, -7]] as const) {
      g.fillStyle = c === tint ? tint : paint(pal, c); g.globalAlpha *= o; g.beginPath(); g.moveTo(-2600, top(-2600) + dy);
      for (let x = -2580; x <= 2600; x += 20) g.lineTo(x, top(x) + dy);
      if (dy) for (let x = 2600; x >= -2600; x -= 20) g.lineTo(x, top(x) + 3); else { g.lineTo(2600, 1600); g.lineTo(-2600, 1600); }
      g.closePath(); g.fill();
    }
    return;
  }
  if (a.art === 'ring') {
    const k = glide(pose.age / 1);
    g.strokeStyle = tint; g.lineWidth = Math.max(5, pose.size * 0.028); g.lineCap = 'round';
    g.setLineDash([g.lineWidth * 2.4, g.lineWidth * 2]); g.lineDashOffset = -t * 26;
    g.beginPath(); g.arc(0, 0, pose.size / 2, -Math.PI / 2, -Math.PI / 2 + TAU * k); g.stroke(); g.setLineDash([]);
    return;
  }
  if (a.art === 'arrow') {
    const [dx, dy] = [a.from ?? 220, a.to ?? 0];
    const k = glide(pose.age / 0.7), w = Math.max(8, pose.size * 0.16), ang = Math.atan2(dy, dx), len = Math.hypot(dx, dy) * k;
    g.rotate(ang); g.strokeStyle = g.fillStyle = tint; g.lineWidth = w; g.lineCap = 'round';
    g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.max(0, len - w * 1.5), 0); g.stroke();
    if (k > 0.2) { g.beginPath(); g.moveTo(len, 0); g.lineTo(len - w * 2.6, -w * 1.7); g.lineTo(len - w * 2.6, w * 1.7); g.closePath(); g.fill(); }
    return;
  }
  if (a.art === 'chart') { // "2, 5, 3, 8": a line that draws itself from left to right, inside a band that widens if `from` is set
    const v = (a.text ?? '').split(/[,;|\s]+/).map(Number.parseFloat).filter(Number.isFinite).slice(0, 24), h = pose.size, w = h * 1.7;
    if (v.length < 2) return;
    const lo = Math.min(...v), span = Math.max(1e-9, Math.max(...v) - lo), px = (i: number) => -w / 2 + (w * i) / (v.length - 1), py = (n: number) => h * 0.36 - ((n - lo) / span) * h * 0.72;
    const k = smooth(pose.age / 3), end = -w / 2 + w * k, line = Math.max(6, h * 0.024);
    g.lineCap = g.lineJoin = 'round';
    if (a.from) { g.fillStyle = paint(pal, 'cool'); g.globalAlpha *= 0.28; const b = (h / 2) * k; g.beginPath(); g.moveTo(-w / 2, 0); g.lineTo(end, -b); g.lineTo(end, b); g.closePath(); g.fill(); g.globalAlpha /= 0.28; }
    g.strokeStyle = paint(pal, 'paper'); g.lineWidth = line * 0.7; g.beginPath(); g.moveTo(-w / 2, -h / 2); g.lineTo(-w / 2, h / 2); g.lineTo(w / 2, h / 2); g.stroke();
    let [x, y] = [px(0), py(v[0])];
    g.strokeStyle = tint; g.lineWidth = line; g.beginPath(); g.moveTo(x, y);
    for (let i = 1; i < v.length && px(i - 1) < end; i++) { const u = clamp((end - px(i - 1)) / (px(i) - px(i - 1))); x = lerp(px(i - 1), px(i), u); y = lerp(py(v[i - 1]), py(v[i]), u); g.lineTo(x, y); }
    g.stroke(); g.fillStyle = tint; g.beginPath(); g.arc(x, y, line * 1.9, 0, TAU); g.fill();
    return;
  }
  // bars: "30:Coal|62:Solar"
  const rows = (a.text ?? '').split('|').map((r) => { const [v, ...n] = r.split(':'); return { v: Number.parseFloat(v) || 0, name: n.join(':').trim() }; }).slice(0, 6);
  const max = Math.max(1, ...rows.map((r) => r.v)), bw = pose.size * 0.26, gap = bw * 0.42, full = rows.length * bw + (rows.length - 1) * gap;
  const cols: Token[] = ['sun', 'hot', 'cool', 'leaf', 'far', 'haze'];
  rows.forEach((r, i) => {
    const h = pose.size * 0.78 * (r.v / max) * spring(pose.age - i * 0.14, 120, 14), x = -full / 2 + i * (bw + gap), y = pose.size * 0.38;
    g.fillStyle = paint(pal, cols[i]); g.beginPath(); g.roundRect(x, y - h, bw, Math.max(0, h), [bw * 0.16, bw * 0.16, 0, 0]); g.fill();
    g.fillStyle = paint(pal, 'paper'); g.textAlign = 'center'; g.textBaseline = 'top';
    // Big enough to read on a phone, unless that would run into the next name.
    const px = Math.max(34, pose.size * 0.075); g.font = `700 ${px}px ${FONT}`;
    const wide = g.measureText(r.name).width, room = bw + gap * 0.8; if (wide > room) g.font = `700 ${(px * room) / wide}px ${FONT}`;
    g.fillText(r.name, x + bw / 2, y + pose.size * 0.03);
  });
}

export const isSpecial = (art: string) => (SPECIALS as readonly string[]).includes(art);

/** Where each copy of a swarm goes. */
export function copiesOf(a: Actor): { dx: number; dy: number; k: number; lag: number }[] {
  if (!a.copies || a.copies.n < 2) return [{ dx: 0, dy: 0, k: 1, lag: 0 }];
  const r = rng(hash(a.id)), n = Math.min(80, a.copies.n);
  // A row, such as a street or a queue: evenly spaced, with every foot on the same line.
  if (a.copies.h < a.size * 0.4) return Array.from({ length: n }, (_, i) => {
    const k = 0.86 + r() * 0.2;
    return { dx: ((i + 0.5 + (r() - 0.5) * 0.16) / n - 0.5) * a.copies!.w, dy: (a.size * (1 - k)) / 2 + (r() - 0.5) * a.copies!.h, k, lag: (i / n) * Math.min(1.4, n * 0.05) };
  });
  const cols = Math.max(1, Math.round(Math.sqrt((n * Math.max(1, a.copies.w)) / Math.max(1, a.copies.h)))), rows = Math.ceil(n / cols);
  return Array.from({ length: n }, (_, i) => ({
    dx: ((i % cols) + 0.5 + (r() - 0.5) * 0.8) / cols * a.copies!.w - a.copies!.w / 2,
    dy: (Math.floor(i / cols) + 0.5 + (r() - 0.5) * 0.8) / rows * a.copies!.h - a.copies!.h / 2,
    k: 0.72 + r() * 0.5,
    lag: (i / n) * Math.min(1.4, n * 0.05),
  })).sort((p, q) => p.dy - q.dy);
}

/* ---------- scenes ---------- */

export function cameraAt(scene: Scene, t: number): Camera {
  let cam: Camera = { x: W / 2, y: H / 2, zoom: 1 };
  for (const c of scene.camera.map((m) => ({ m, at: cueTime(scene, m) })).sort((a, b) => a.at - b.at)) {
    if (t <= c.at && c.at > 0.01) break;
    const k = c.at <= 0.01 && c.m.dur <= 0.1 ? 1 : glide((t - c.at) / Math.max(0.1, c.m.dur));
    cam = { x: lerp(cam.x, c.m.x, k), y: lerp(cam.y, c.m.y, k), zoom: lerp(cam.zoom, c.m.zoom, k) };
  }
  // A camera that never quite sits still.
  return { x: cam.x + 5 * Math.sin(t * 0.31), y: cam.y + 3 * Math.sin(t * 0.43 + 1), zoom: cam.zoom * (1 + 0.004 * t / (1 + t * 0.05)) };
}

export function toDepth(g: Ctx, cam: Camera, depth: number) {
  const z = 1 + (cam.zoom - 1) * Math.min(1.6, depth);
  g.translate(W / 2, H / 2);
  g.scale(z, z);
  g.translate(-W / 2 - (cam.x - W / 2) * depth, -H / 2 - (cam.y - H / 2) * depth);
}

export type DrawOptions = { min?: number; max?: number; hideText?: boolean; onlyText?: boolean; nudge?: { id: string; amount: number } | null };

/** Draws one scene into a 1600 by 900 space. */
export function drawScene(g: Ctx, film: Pick<Film, 'rigs' | 'palette'>, scene: Scene, t: number, o: DrawOptions = {}) {
  const pal = film.palette, cam = cameraAt(scene, t);
  const lo = o.min ?? -Infinity, hi = o.max ?? Infinity;
  type Job = { depth: number; order: number; run: () => void };
  const jobs: Job[] = [];
  for (const layer of setLayers(scene.set, scene.seed, pal))
    if (!o.onlyText && layer.depth >= lo && layer.depth < hi) jobs.push({ depth: layer.depth, order: -1, run: () => { g.save(); toDepth(g, cam, layer.depth); layer.draw(g, t); g.restore(); } });

  // A thin sheet of air in front of the far scenery, so the eye knows what is backdrop and what is not.
  const [air, thick] = AIR[scene.set] ?? AIR.plain;
  if (thick && !o.onlyText && 0.62 >= lo && 0.62 < hi) jobs.push({ depth: 0.62, order: -1, run: () => { g.save(); g.globalAlpha *= thick; g.fillStyle = paint(pal, air); g.fillRect(-10, -10, W + 20, H + 20); g.restore(); } });

  scene.actors.forEach((a, i) => {
    if (a.depth < lo || a.depth >= hi || (o.hideText && isText(a.art)) || (o.onlyText && !isText(a.art))) return;
    jobs.push({ depth: isText(a.art) ? 50 : a.depth, order: i, run: () => {
      const rig = isSpecial(a.art) ? null : findRig(film, a.art);
      if (rig === undefined) return;
      const words = isText(a.art);
      g.save();
      if (!words) toDepth(g, cam, a.depth);
      for (const c of copiesOf(a)) {
        const pose = poseActor(scene, a, t, c.lag);
        if (pose.alpha <= 0.002) continue;
        // Whatever stands on the ground gets a small shadow at its feet, so nobody has to stage one.
        const feet = pose.y + pose.size / 2, high = Math.abs(feet - 800);
        if (rig && !a.copies && high < 60 && a.idle !== 'float' && a.depth > 0.8 && a.depth < 1.2 && GROUND.includes(scene.set)) {
          g.save(); g.globalAlpha = 0.2 * clamp(pose.alpha) * (1 - high / 60); g.fillStyle = paint(pal, 'ink');
          g.beginPath(); g.ellipse(pose.x, feet + 3, Math.min(330, (pose.size * rig.w) / rig.h * 0.56), Math.min(15, 5 + pose.size * 0.026), 0, 0, TAU); g.fill(); g.restore();
        }
        g.save();
        g.globalAlpha = clamp(pose.alpha);
        const at = words ? textPlace(g, scene, a, pose, cam, t) : pose;
        g.translate(at.x + c.dx, at.y + c.dy);
        g.rotate((pose.rot * Math.PI) / 180);
        const n = o.nudge?.id === a.id ? o.nudge.amount : 0;
        if (n) g.rotate(n * 0.12);
        g.scale(pose.sx * c.k * (a.flip ? -1 : 1) * (1 + Math.abs(n) * 0.06), pose.sy * c.k * (1 + Math.abs(n) * 0.06));
        if (rig) drawRig(g, rig, pal, pose.size, t + c.lag * 7, a.tint, a.act ? glide((t - cueTime(scene, a.act)) / 0.9) : 0);
        else { if (a.flip) g.scale(-1, 1); drawSpecial(g, scene, a, pal, pose, t); }
        g.restore();
      }
      g.restore();
    } });
  });
  jobs.sort((a, b) => a.depth - b.depth || a.order - b.order).forEach((j) => j.run());
}

/** Draws the whole film at time t, transitions included. */
export function drawFilm(g: Ctx, film: Film, t: number) {
  if (!film.scenes.length) return;
  const { index, local } = sceneAt(film, t);
  const scene = film.scenes[index], prev = film.scenes[index - 1];
  if (!prev || local >= CROSS || scene.transition === 'cut') return drawScene(g, film, scene, local);
  const k = glide(local / CROSS), end = sceneLength(prev);
  g.save();
  if (scene.transition === 'iris') {
    drawScene(g, film, prev, end + local);
    g.fillStyle = paint(film.palette, 'haze'); g.beginPath(); g.arc(W / 2, H / 2, k * 960, 0, TAU); g.fill();
    g.beginPath(); g.arc(W / 2, H / 2, Math.max(0, k * 960 - 26 * (1 - k)), 0, TAU); g.clip();
    drawScene(g, film, scene, local);
  } else {
    const [dx, dy] = scene.transition === 'push' ? [W, 0] : [0, H];
    g.save(); g.translate(-dx * k, -dy * k); g.beginPath(); g.rect(0, 0, W, H); g.clip(); drawScene(g, film, prev, end + local); g.restore();
    g.translate(dx * (1 - k), dy * (1 - k)); g.beginPath(); g.rect(0, 0, W, H); g.clip(); drawScene(g, film, scene, local);
  }
  g.restore();
}

/** A moment that shows a scene off: two thirds through, once most things have arrived. */
export function posterTime(scene: Scene): number {
  const last = Math.max(0, ...scene.actors.map((a) => cueTime(scene, a.enter)));
  return Math.min(sceneLength(scene) - 0.3, Math.max(last + 1.1, beatStart(scene, scene.beats.length - 1) * 0.8));
}

/** Topmost actor under a point in stage coordinates. */
export function hitActor(g: Ctx, film: Pick<Film, 'rigs' | 'palette'>, scene: Scene, t: number, px: number, py: number): Actor | null {
  const cam = cameraAt(scene, t);
  const order = scene.actors.map((a, i) => ({ a, i })).sort((p, q) => (isText(q.a.art) ? 50 : q.a.depth) - (isText(p.a.art) ? 50 : p.a.depth) || q.i - p.i);
  for (const { a } of order) {
    const pose = poseActor(scene, a, t);
    if (pose.alpha < 0.2) continue;
    if (isText(a.art)) {
      const q = textPlace(g, scene, a, pose, cam, t);
      if (Math.abs(px - q.x) < q.w / 2 && Math.abs(py - q.y) < q.h / 2) return a;
      continue;
    }
    const { x, y } = fromScreen(cam, a.depth, px, py);
    const rig = isSpecial(a.art) ? null : findRig(film, a.art);
    const w = a.copies ? a.copies.w : pose.size * (rig ? rig.w / rig.h : 1), h = a.copies ? a.copies.h : pose.size;
    if (Math.abs(x - pose.x) < w / 2 && Math.abs(y - pose.y) < h / 2) return a;
  }
  return null;
}
export function fromScreen(cam: Camera, depth: number, px: number, py: number) {
  const z = 1 + (cam.zoom - 1) * Math.min(1.6, depth);
  return { x: (px - W / 2) / z + W / 2 + (cam.x - W / 2) * depth, y: (py - H / 2) / z + H / 2 + (cam.y - H / 2) * depth };
}
